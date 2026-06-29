function isConnectionError(err) {
  return [
    err && err.name,
    err && err.code,
    err && err.parent && err.parent.code,
    err && err.original && err.original.code
  ].includes('SequelizeConnectionRefusedError') || [
    err && err.code,
    err && err.parent && err.parent.code,
    err && err.original && err.original.code
  ].includes('ECONNREFUSED');
}

function printDatabaseHelp(context) {
  console.error(`\n${context} could not connect to MySQL.`);
  console.error('Check these before running again:');
  console.error('- MySQL server is running.');
  console.error('- DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, and DB_NAME in .env are correct.');
  console.error('- The database exists and the user has permission to create tables.');
  console.error('\nLocal example: start MySQL, create exam_portal, update .env, then run npm start.\n');
}

module.exports = {
  isConnectionError,
  printDatabaseHelp
};
