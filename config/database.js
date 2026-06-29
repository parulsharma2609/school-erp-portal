const { Sequelize } = require('sequelize');

function cleanEnvValue(value) {
  if (!value) return '';
  return String(value).trim().replace(/^['"]|['"]$/g, '');
}

function normalizeMysqlHost(host) {
  const cleaned = cleanEnvValue(host || '127.0.0.1');
  return cleaned === 'localhost' || cleaned === '::1' ? '127.0.0.1' : cleaned;
}

function firstValue(...values) {
  return values.map(cleanEnvValue).find(Boolean);
}

const dbName = firstValue(process.env.MYSQL_DATABASE, process.env.DB_NAME);
const dbUser = firstValue(process.env.MYSQL_USER, process.env.DB_USER);
const dbPassword = firstValue(process.env.MYSQL_PASSWORD, process.env.DB_PASSWORD, process.env.DB_PASS);
const dbHost = normalizeMysqlHost(firstValue(process.env.MYSQL_HOST, process.env.DB_HOST));
const dbPort = Number(firstValue(process.env.MYSQL_PORT, process.env.DB_PORT) || 3306);
const dbUrl = firstValue(process.env.MYSQL_URL, process.env.DATABASE_URL);

const commonOptions = {
  dialect: 'mysql',
  logging: String(process.env.DB_LOGGING || '').toLowerCase() === 'true' ? console.log : false,
  dialectOptions: {
    charset: 'utf8mb4',
    ssl: String(process.env.MYSQL_SSL || '').toLowerCase() === 'true' ? {} : undefined
  },
  define: {
    underscored: true,
    timestamps: true
  },
  pool: {
    max: 10,
    min: 0,
    acquire: 30000,
    idle: 10000
  }
};

function normalizedDatabaseUrl(url) {
  const parsed = new URL(url);
  parsed.hostname = normalizeMysqlHost(parsed.hostname);
  return parsed.toString();
}

const sequelize = dbUrl
  ? new Sequelize(normalizedDatabaseUrl(dbUrl), commonOptions)
  : new Sequelize(dbName, dbUser, dbPassword, {
    ...commonOptions,
    host: dbHost,
    port: dbPort
  });

module.exports = sequelize;
