const jwt = require("jsonwebtoken")
const User = require("../db").User

// Determine if connection is secure (direct HTTPS or via reverse proxy)
function isSecureConnection(req) {
    return req.secure || req.headers['x-forwarded-proto'] === 'https'
}

function getCookieOptions(req) {
    return {
        httpOnly: true,
        secure: isSecureConnection(req),
        sameSite: 'lax',
        maxAge: 8 * 60 * 60 * 1000  // 8 hours (matches JWT expiry)
    }
}

async function authenticateToken(req, res, next) {
    const token = req.cookies['authcookie'];
    if (!token) return res.redirect('/login');

    try {
        const payload = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
        const user = await User.findById(payload._id);
        if (!user) return res.redirect('/login');

        req.user = user;

        const newToken = generateToken(user);
        res.cookie('authcookie', newToken, getCookieOptions(req))
        next();
    } catch (err) {
        res.clearCookie('authcookie');
        return res.redirect('/login');
    }
}

function generateToken(user) {
    return jwt.sign({ _id: user._id, role: user.role }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: '8h' })
}

module.exports = { authenticateToken, generateToken, getCookieOptions }