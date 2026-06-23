const express = require("express")
const { authenticateToken } = require("../middleware/jwt")
const { User, Organization, Shifts } = require("../db")

const router = express.Router()

router.get("/moj-grafik", authenticateToken, async (req, res) => {
    const shifts = await Shifts.find({ user: req.user.id })
    res.render("myshifts", {
        title: "Mój grafik",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        organization: req.user.organization,
        shifts: shifts
    })
})

module.exports = router