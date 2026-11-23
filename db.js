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
            fte: { type: Number, default: 1 },
            absences: [{
                date: String,
                start_date: String,
                end_date: String,
                type: String,
                status: { type: String, default: 'approved' },
                note: String
            }]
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
        short_name: String,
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
            availability_to_days: { type: Number, default: 15 },
            open_hours: {
                start: String,
                end: String
            },
            // working_days: array of weekday numbers: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
            // Default: Mon–Fri (1,2,3,4,5)
            working_days: { type: [Number], default: [1, 2, 3, 4, 5] },
            shifts: [{
                name: String,
                start: String,
                end: String
            }],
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
        title: String,
        status: { type: String, enum: ['draft', 'published'], default: 'draft' },
        demand: Array,
        schedule: Array,
        created_by: String,
        created_at: { type: Date, default: Date.now },
        updated_by: String,
        updated_at: { type: Date, default: Date.now },
        published_at: Date
    }),
    'Shifts',
    true,
    'Shifts',
)

const Availability = mongoose.model(
    'Availability',
    new Schema({
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        username: String,
        organization: String,
        month: { type: Number, required: true }, // 1 - 12 (Target month: next month)
        year: { type: Number, required: true },  // Target year
        entries: [{
            day: Number, // 1 - 31
            date: String, // 'YYYY-MM-DD'
            status: {
                type: String,
                enum: ['available', 'unavailable', 'shift', 'custom', ''],
                default: ''
            },
            shift_name: String,
            time_start: String,
            time_end: String,
            note: String
        }],
        general_note: String,
        submitted_at: { type: Date, default: Date.now },
        updated_at: { type: Date, default: Date.now }
    }),
    'Availability',
    true,
    'Availability',
)

module.exports.connectDB = connectDB
module.exports.User = User
module.exports.Organization = Organization
module.exports.Shifts = Shifts
module.exports.Availability = Availability

