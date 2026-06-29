'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('certificate_issues', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      tenant_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'tenants',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      certificate_number: {
        type: Sequelize.STRING(100),
        allowNull: false
      },
      certificate_type: {
        type: Sequelize.STRING(50),
        allowNull: false
      },
      layout_type: {
        type: Sequelize.STRING(20),
        allowNull: false
      },
      student_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      teacher_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      session_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'academic_sessions',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      created_by: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      issued_by: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      issue_date: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      },
      pdf_url: {
        type: Sequelize.STRING(255),
        allowNull: true
      },
      verification_hash: {
        type: Sequelize.STRING(64),
        allowNull: false
      },
      serialized_data: {
        type: Sequelize.JSON,
        allowNull: false
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP')
      }
    });

    await queryInterface.addIndex('certificate_issues', ['tenant_id', 'certificate_number'], {
      unique: true,
      name: 'uq_tenant_cert_num'
    });

    await queryInterface.addIndex('certificate_issues', ['verification_hash'], {
      unique: true,
      name: 'uq_cert_hash'
    });

    await queryInterface.addIndex('certificate_issues', ['tenant_id', 'student_id'], {
      name: 'idx_student'
    });

    await queryInterface.addIndex('certificate_issues', ['tenant_id', 'teacher_id'], {
      name: 'idx_teacher'
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable('certificate_issues');
  }
};
