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
    let users;
    if (req.user.organization === 'global') {
        users = await User.find()
    } else {
        users = await User.find({ organization: req.user.organization })
    }
    res.render("admin-crew-settings", {
        title: "Załoga",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        users: users
    })
})

router.get('/admin/crew/delete/:id', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const user = await User.findByIdAndDelete(req.params.id)
    res.redirect("/admin/crew")
})

router.get("/admin/organizations/register", authenticateToken, (req, res) => {
    if (req.user.role !== "admin" && req.user.organization !== 'global') {
        return res.redirect("/")
    }
    res.render("reg-org", {
        title: "Rejestracja organizacji",
        user: req.user,
        organization: req.user.organization,
        superadmin: req.user.organization === 'global',
        icon: "/images/dyspoflex-ico.svg"
    })
})

router.post('/admin/organizations/register', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    console.log(req.body)
    Organization.create({
        name: req.body.name,
        address: req.body.address,
        zipCode: req.body.zipCode,
        city: req.body.city,
        NIP: req.body.NIP,
        settings: {
            availability_to_days: parseInt(req.body.availability_to_days) || 14,
            shifts: [
                "8:00 - 16:00"
            ]
        }
    })
    res.redirect('/admin/organizations')
})

router.get("/admin/organizations", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin" && req.user.organization !== 'global') {
        return res.redirect("/")
    }
    const organizations = await Organization.find()
    res.render("admin-org-settings", {
        title: "Organizacja",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        organizations: organizations,
        admin: req.user.role === 'admin',
        organization: req.user.organization

    })
})

module.exports = router
