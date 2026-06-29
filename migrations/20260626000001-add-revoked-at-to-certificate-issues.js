'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('certificate_issues', 'revoked_at', {
      type: Sequelize.DATE,
      allowNull: true,
      defaultValue: null,
      after: 'pdf_url'
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('certificate_issues', 'revoked_at');
  }
};
