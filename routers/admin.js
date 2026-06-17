const express = require("express")
const { authenticateToken } = require("../middleware/jwt")

const router = express.Router()

router.get("/admin", authenticateToken, (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    res.render("admin", {
        title: "Panel administracyjny",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin'
    })
})

module.exports = router
