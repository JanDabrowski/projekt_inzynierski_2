const express = require("express")
const { authenticateToken } = require("../middleware/jwt")
const { User, Organization } = require("../db")

const router = express.Router()

router.get("/admin", authenticateToken, (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    res.render("admin", {
        title: "Panel administracyjny",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        superadmin: req.user.organization === 'global'
    })
})

router.get("/admin/crew", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const isGlobalAdmin = req.user.organization === 'global';
    let users;
    let selectedOrg = req.query.org || '';
    if (isGlobalAdmin) {
        if (selectedOrg && selectedOrg !== 'all') {
            users = await User.find({ organization: selectedOrg }).lean();
        } else {
            users = await User.find().lean();
        }
    } else {
        users = await User.find({ organization: req.user.organization }).lean();
    }

    const organizations = await Organization.find().sort({ name: 1 }).lean();

    res.render("admin-crew-settings", {
        title: "Załoga",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        isGlobalAdmin: isGlobalAdmin,
        queryError: req.query.error,
        querySuccess: req.query.success,
        organizations: organizations.map(o => ({ ...o, isSelected: o.name === selectedOrg })),
        selectedOrg: selectedOrg,
        users: users.map(u => ({
            ...u,
            isAdmin: u.role === 'admin',
            isActive: u.is_verified || u.is_active
        }))
    })
})

router.get("/admin/crew/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");

    const targetUser = await User.findById(req.params.id).lean();
    if (!targetUser) return res.redirect("/admin/crew");

    // Local admin can only view/edit users in their organization
    if (req.user.organization !== 'global' && targetUser.organization !== req.user.organization) {
        return res.redirect("/admin/crew");
    }

    const organizations = await Organization.find().sort({ name: 1 }).lean();

    const formatDateInput = (date) => {
        if (!date) return '';
        try {
            const d = new Date(date);
            return d.toISOString().split('T')[0];
        } catch (e) {
            return '';
        }
    };

    res.render("admin-crew-edit", {
        title: `Edycja pracownika: ${targetUser.meta?.first_name || ''} ${targetUser.meta?.last_name || ''}`,
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        isGlobalAdmin: req.user.organization === 'global',
        success: req.query.success === 'true',
        error: req.query.error || null,
        targetUser: {
            ...targetUser,
            agreement_start_str: formatDateInput(targetUser.meta?.agreement_start_date),
            agreement_end_str: formatDateInput(targetUser.meta?.agreement_end_date),
            fte: targetUser.meta?.fte || 1.0,
            absences: targetUser.meta?.absences || []
        },
        organizations: organizations.map(o => ({ ...o, isSelected: o.name === targetUser.organization })),
        isAdminRole: targetUser.role === 'admin',
        isUserRole: targetUser.role === 'user'
    });
});

router.post("/admin/crew/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.redirect("/admin/crew");

    // Check permissions: local admin only within their organization
    if (req.user.organization !== 'global' && targetUser.organization !== req.user.organization) {
        return res.status(403).redirect("/admin/crew?error=" + encodeURIComponent("Brak uprawnień do edycji pracownika innej organizacji."));
    }

    // Role assignment (admin or user)
    if (req.body.role === 'admin' || req.body.role === 'user') {
        targetUser.role = req.body.role;
    }

    // Organization (editable ONLY by global admin)
    if (req.user.organization === 'global' && req.body.organization) {
        targetUser.organization = req.body.organization;
    }

    // Email update
    if (req.body.email && req.body.email.trim() && req.body.email.trim() !== targetUser.email) {
        const newEmail = req.body.email.trim();
        const existingEmail = await User.findOne({ email: newEmail, _id: { $ne: targetUser._id } });
        if (existingEmail) {
            return res.redirect(`/admin/crew/edit/${targetUser._id}?error=${encodeURIComponent("Podany adres e-mail jest już zajęty przez innego użytkownika.")}`);
        }
        targetUser.email = newEmail;
        targetUser.username = newEmail;
    }

    // Verification / activation status
    targetUser.is_verified = req.body.is_verified === 'on' || req.body.is_verified === 'true' || req.body.is_verified === true;

    // Metadata
    if (!targetUser.meta) targetUser.meta = {};
    if (req.body.first_name) targetUser.meta.first_name = req.body.first_name.trim();
    if (req.body.last_name) targetUser.meta.last_name = req.body.last_name.trim();
    if (req.body.phone) targetUser.meta.phone = req.body.phone.trim();
    if (req.body.address) targetUser.meta.address = req.body.address.trim();
    if (req.body.city) targetUser.meta.city = req.body.city.trim();
    if (req.body.state) targetUser.meta.state = req.body.state.trim();
    if (req.body.zip) targetUser.meta.zip = req.body.zip.trim();
    if (req.body.country) targetUser.meta.country = req.body.country.trim();

    // Wymiar etatu (FTE) - kluczowe dla ScheduleValidator
    if (req.body.fte) {
        const parsedFte = parseFloat(req.body.fte);
        targetUser.meta.fte = (!isNaN(parsedFte) && parsedFte > 0) ? parsedFte : 1.0;
    }

    if (req.body.agreement_type) targetUser.meta.agreement_type = req.body.agreement_type;
    if (req.body.agreement_status) targetUser.meta.agreement_status = req.body.agreement_status;
    if (req.body.agreement_start_date) targetUser.meta.agreement_start_date = new Date(req.body.agreement_start_date);
    if (req.body.agreement_end_date) targetUser.meta.agreement_end_date = new Date(req.body.agreement_end_date);

    // Nieobecności i urlopy
    if (req.body.absences) {
        try {
            const parsedAbs = JSON.parse(req.body.absences);
            if (Array.isArray(parsedAbs)) {
                targetUser.meta.absences = parsedAbs;
            }
        } catch (e) { }
    }

    // Zmiana hasła przez administratora
    if (req.body.new_password && req.body.new_password.trim().length > 0) {
        const bcrypt = require('bcrypt');
        targetUser.hash_password = await bcrypt.hash(req.body.new_password.trim(), 10);
    }

    targetUser.updated_at = new Date();
    await targetUser.save();

    res.redirect(`/admin/crew/edit/${targetUser._id}?success=true`);
});

router.get('/admin/crew/delete/:id', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.redirect("/admin/crew");

    if (req.user.organization !== 'global' && targetUser.organization !== req.user.organization) {
        return res.redirect("/admin/crew");
    }

    await User.findByIdAndDelete(req.params.id);
    res.redirect("/admin/crew");
})

router.get("/admin/organizations/register", authenticateToken, (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    if (req.user.organization !== 'global') {
        return res.redirect("/admin")
    }
    res.render("reg-org", {
        title: "Rejestracja organizacji",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        superadmin: true,
        icon: "/images/dyspoflex-ico.svg"
    })
})

router.post('/admin/organizations/register', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    if (req.user.organization !== 'global') {
        return res.status(403).redirect("/admin")
    }
    await Organization.create({
        name: req.body.name,
        address: req.body.address,
        zip: req.body.zip || req.body.zipCode,
        city: req.body.city,
        state: req.body.state,
        country: req.body.country,
        tax_id: req.body.tax_id || req.body.NIP,
        settings: {
            availability_to_days: parseInt(req.body.availability_to_days) || 15,
            shifts: [
                { name: 'Poranna', start: '08:00', end: '16:00' }
            ]
        }
    })
    res.redirect('/admin/organizations')
})

router.get("/admin/organizations", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    if (req.user.organization !== 'global') {
        return res.redirect("/admin")
    }
    const organizations = await Organization.find().sort({ name: 1 }).lean()
    res.render("admin-org-settings", {
        title: "Organizacje",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        organizations: organizations,
        admin: req.user.role === 'admin',
        superadmin: true,
        organization: req.user.organization

    })
})

router.get("/admin/organization", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    if (req.user.organization === 'global') {
        return res.redirect("/admin/organizations")
    }
    const org = await Organization.findOne({ name: req.user.organization }).lean()
    if (org) {
        return res.redirect(`/admin/org/edit/${org._id}`)
    }
    return res.redirect("/admin")
})

router.get("/admin/org/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const isGlobalAdmin = req.user.organization === 'global';
    const org = await Organization.findById(req.params.id).lean()
    if (!org) {
        return res.redirect(isGlobalAdmin ? '/admin/organizations' : '/admin')
    }

    if (!isGlobalAdmin && req.user.organization !== org.name) {
        return res.redirect('/admin')
    }
    res.render("admin-org-edit", {
        title: "Edycja organizacji",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        superadmin: isGlobalAdmin,
        org: org
    })
})

router.post("/admin/org/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const isGlobalAdmin = req.user.organization === 'global';
    try {
        const orgId = req.params.id;
        const org = await Organization.findById(orgId);
        if (!org) return res.redirect(isGlobalAdmin ? '/admin/organizations' : '/admin');

        if (!isGlobalAdmin && req.user.organization !== org.name) {
            return res.redirect('/admin');
        }

        org.name = req.body.name;
        org.short_name = req.body.short_name;
        if (!org.settings) org.settings = {};
        org.settings.availability_to_days = parseInt(req.body.availability_to_days) || 15;
        org.settings.open_hours = {
            start: req.body.open_hours_start,
            end: req.body.open_hours_end
        };

        if (req.body.shifts) {
            org.settings.shifts = JSON.parse(req.body.shifts);
        } else {
            org.settings.shifts = [];
        }

        // Dni robocze (0=Nd, 1=Pn, 2=Wt, 3=Śr, 4=Czw, 5=Pt, 6=Sob)
        if (req.body.working_days) {
            const wd = Array.isArray(req.body.working_days)
                ? req.body.working_days.map(Number)
                : [Number(req.body.working_days)];
            org.settings.working_days = wd.filter(d => d >= 0 && d <= 6);
        } else {
            org.settings.working_days = [];
        }

        await org.save();
        res.redirect(isGlobalAdmin ? '/admin/organizations' : '/admin');
    } catch (err) {
        console.error(err);
        res.redirect('/admin/org/edit/' + req.params.id);
    }
})

module.exports = router
