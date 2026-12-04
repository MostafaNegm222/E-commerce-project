const ALLOWED_OPERATORS = ["gt", "gte", "lt", "lte", "in"];
// Fields a client may never filter or select, whatever the model.
const BLOCKED_FIELDS = [
    "isDeleted", "password", "resetToken", "resetTokenExpired",
    "confirmOTP", "OTPExpired", "googleId", "__v",
];
const MAX_LIMIT = 100;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

class ApiFeatures {

    // options.blockedFields: extra fields the client may not filter on
    // (for example "user" when the base query is already scoped to the caller).
    constructor (query, queryStr, options = {}) {
        this.query = query
        this.queryStr = queryStr || {}
        this.blocked = new Set([...BLOCKED_FIELDS, ...(options.blockedFields || [])])
        this.filterQuery = {}
        this.searchQuery = {}
    }

    filter() {
        const exclusiveFields = ['sort','search','fields','page','limit','skip']
        const safe = {}
        for (const [key, value] of Object.entries(this.queryStr)) {
            if (exclusiveFields.includes(key)) continue
            if (key.startsWith("$") || key.includes(".") || this.blocked.has(key)) continue
            if (value && typeof value === "object" && !Array.isArray(value)) {
                const ops = {}
                for (const [op, v] of Object.entries(value)) {
                    if (!ALLOWED_OPERATORS.includes(op)) continue
                    ops[`$${op}`] = op === "in" ? String(v).split(",") : v
                }
                if (Object.keys(ops).length) safe[key] = ops
            } else if (typeof value === "string") {
                safe[key] = value
            }
        }
        this.filterQuery = safe
        this.query = this.query.find(safe)
        return this
    }

    search () {
        if (typeof this.queryStr.search === "string" && this.queryStr.search) {
            const keyword = escapeRegex(this.queryStr.search.slice(0, 100));
            const searchQuery = {$or : [
                {name : {$regex : `^${keyword}`,$options : "i"}},
                {description : {$regex : keyword,$options : "i"}},
            ]}
            this.searchQuery = searchQuery
            this.query = this.query.find(searchQuery)
        }
        return this
    }

    sort () {
        if (typeof this.queryStr.sort === "string" && this.queryStr.sort) {
            const sortBy = this.queryStr.sort.split(",")
                .filter((f) => f && !this.blocked.has(f.replace(/^-/, "")))
                .join(" ")
            this.query = this.query.sort(sortBy || "-createdAt")
        }else {
            this.query = this.query.sort("-createdAt")
        }
        return this
    }

    fields () {
        if (typeof this.queryStr.fields === "string" && this.queryStr.fields) {
            const wanted = this.queryStr.fields.split(",")
                .filter((f) => f && !f.startsWith("-") && !this.blocked.has(f))
            this.query = wanted.length ? this.query.select(wanted.join(" ")) : this.query.select("-__v")
        }else {
            this.query = this.query.select("-__v")
        }
        return this
    }

    pagination () {
        const page = Math.max(1, Math.floor(Number(this.queryStr.page)) || 1)
        const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(this.queryStr.limit)) || 10))
        const skip = (page - 1) * limit
        this.query = this.query.skip(skip).limit(limit)
        return this
    }
}


module.exports = ApiFeatures
