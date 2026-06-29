module.exports = (sequelize, DataTypes) => {
  const ReportCardTermCategory = sequelize.define('ReportCardTermCategory', {
    tenant_id: { type: DataTypes.INTEGER, allowNull: false },
    term_id: { type: DataTypes.INTEGER, allowNull: false },
    category_name: { type: DataTypes.STRING, allowNull: false },
    calculation_rule: { type: DataTypes.ENUM('DIRECT', 'RAW_SUM', 'BEST_OF', 'AVERAGE'), defaultValue: 'RAW_SUM' },
    rule_value: { type: DataTypes.INTEGER, allowNull: true },
    weightage_max: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
    display_order: { type: DataTypes.INTEGER, defaultValue: 0 }
  }, {
    tableName: 'report_card_term_categories',
    underscored: true
  });
  
  ReportCardTermCategory.associate = function(models) {
    // Associations are handled globally in models/index.js
  };
  return ReportCardTermCategory;
};