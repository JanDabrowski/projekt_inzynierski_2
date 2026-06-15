const config = {
    DB_NAME: process.env.DB_NAME || 'test',
    DB_HOST: process.env.DB_HOST || 'localhost',
    DB_PORT: process.env.DB_PORT || 27017,
    app_port: process.env.APP_PORT || 3000,
}

module.exports = config