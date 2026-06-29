const { Class, sequelize } = require('../models');
const formatClassName = require('../utils/formatClassName');

/**
 * Returns classes for a tenant sorted in true academic order.
 * Each instance has a `.label` property set via formatClassName() — the single
 * source of truth for class display strings (no duplicate section names).
 *
 * Ordering: MasterClass.level_order ASC → class_name ASC
 * - level_order is the authoritative academic rank set in super-admin setup
 *   (e.g. Nursery=1, LKG=2, UKG=3, Class 1=4 … Class 12=15)
 * - master_class_id (FK integer) is NOT used for ordering because its numeric
 *   value reflects insertion order, not academic order
 * - Classes with no MasterClass assignment sort last (COALESCE to 999999)
 *
 * This is the single source of truth for class loading across the product.
 * No controller or service should call Class.findAll() directly for UI lists
 * or filters — all class retrieval must go through this service.
 */
async function getClasses(tenantId, { includeInactive = false } = {}) {
  const MasterClass = sequelize.models.MasterClass;
  const where = { tenant_id: tenantId };
  if (!includeInactive) where.is_active = true;

  const rows = await Class.findAll({
    where,
    include: [{ model: MasterClass, attributes: ['level_order'], required: false }],
    order: [
      [sequelize.literal('COALESCE(`MasterClass`.`level_order`, 999999)'), 'ASC'],
      ['class_name', 'ASC']
    ]
  });

  rows.forEach(c => { c.label = formatClassName(c); });
  return rows;
}

/**
 * Returns a Map<lowercased class_name → class_id> for fast CSV/import lookups.
 * Includes inactive classes so archived class names still resolve during import.
 */
async function getClassNameMap(tenantId) {
  const classes = await Class.findAll({ where: { tenant_id: tenantId } });
  return new Map(classes.map(c => [c.class_name.toLowerCase(), c.id]));
}

/**
 * Returns classes for the Promotions wizard — sorted highest level first
 * so the terminal class (Class 12) appears at the top of the list.
 */
async function getClassesForPromotion(tenantId) {
  const MasterClass = sequelize.models.MasterClass;
  return Class.findAll({
    where: { tenant_id: tenantId },
    include: [{ model: MasterClass, attributes: ['level_order'], required: false }],
    order: [
      [sequelize.literal('COALESCE(`MasterClass`.`level_order`, 0)'), 'DESC'],
      ['class_name', 'ASC']
    ]
  });
}

module.exports = { getClasses, getClassNameMap, getClassesForPromotion };
