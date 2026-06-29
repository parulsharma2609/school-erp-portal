require('dotenv').config({ quiet: true });

const {
  sequelize
} = require('../models');
const { isConnectionError, printDatabaseHelp } = require('../utils/db-error');
const { bootstrapInitialData } = require('../services/bootstrap');

async function seed() {
  await sequelize.sync();
  await bootstrapInitialData();
}

seed()
  .then(() => sequelize.close())
  .catch(async (err) => {
    if (isConnectionError(err)) {
      printDatabaseHelp('Seed script');
    } else {
      console.error(err);
    }
    await sequelize.close();
    process.exit(1);
  });
