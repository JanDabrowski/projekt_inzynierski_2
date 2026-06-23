const mongoose = require('mongoose')
const config = require('./config')
const Schema = mongoose.Schema

const connectDB = async () => {
    const dbUri = `mongodb://${config.DB_HOST}:${config.DB_PORT}/${config.DB_NAME}`
    while (true) {
        try {
            await mongoose.connect(dbUri)
            console.log('MongoDB connected')
            break
        } catch (error) {
            console.error('Failed to connect to MongoDB, retrying in 5 seconds...', error.message)
            await new Promise(resolve => setTimeout(resolve, 5000))
        }
    }
}

const User = mongoose.model(
    'User',
    new Schema({
        username: String,
        email: String,
        hash_password: String,
        role: String,
        created_at: Date,
        updated_at: Date,
        organization: String,
        ver_code: String,
        is_verified: Boolean,
        reset_token: String,
        meta: {
            first_name: String,
            last_name: String,
            phone: String,
            address: String,
            city: String,
            state: String,
            zip: String,
            country: String,
            agreement_start_date: Date,
            agreement_end_date: Date,
            agreement_status: String,
            agreement_type: String,
            agreement_file: String,
        }
    }),
    'User',
    true,
    'User',
)

const Organization = mongoose.model(
    'Organization',
    new Schema({
        name: String,
        address: String,
        city: String,
        state: String,
        zip: String,
        country: String,
        tax_id: String,
        logo: String,
        created_at: Date,
        updated_at: Date,
        settings: {
            availability_to_days: Number,
            shifts: Array,
        }
    }),
    'Organization',
    true,
    'Organization',
)

const Shifts = mongoose.model(
    'Shifts',
    new Schema({
        organization: String,
        month: Number,
        year: Number,
        created_by: String,
        created_at: Date,
        updated_by: String,
        updated_at: Date,
        schedule: Array,
    }),
    'Shifts',
    true,
    'Shifts',
)

module.exports.connectDB = connectDB
module.exports.User = User
module.exports.Organization = Organization
module.exports.Shifts = Shifts
