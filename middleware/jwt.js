const jwt = require("jsonwebtoken")
const User = require("../db").User

async function authenticateToken(req, res, next) {
    const token = req.cookies['authcookie'];
    if (!token) return res.status(401).redirect('/login');

    try {
        const payload = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
        const user = await User.findById(payload._id);
        if (!user) return res.status(401).redirect('/login');

        req.user = user;

        const newToken = generateToken(user);
        res.cookie('authcookie', newToken, { httpOnly: true, secure: true, sameSite: 'strict' })
        next();
    } catch (err) {
        return res.status(401).redirect('/login');
    }
}

function generateToken(user) {
    return jwt.sign({ _id: user._id, role: user.role }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: '15m' })
}

module.exports = { authenticateToken, generateToken }