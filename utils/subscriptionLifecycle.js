function getSubscriptionLifecycle(subscription) {
  if (!subscription) return 'UNKNOWN';
  if (subscription.status === 'HOLD') return 'HOLD';
  if (!subscription.expires_at) return 'ACTIVE';

  const now = new Date();
  const expiresAt = new Date(subscription.expires_at);

  if (now < expiresAt) return 'ACTIVE';

  const diffTime = now.getTime() - expiresAt.getTime();
  const diffDays = diffTime / (1000 * 60 * 60 * 24);

  if (diffDays <= 15) return 'GRACE_PERIOD';
  if (diffDays <= 30) return 'READ_ONLY';
  return 'LOCKED';
}

function getDaysUntilLock(subscription) {
  if (!subscription || !subscription.expires_at) return null;
  
  const now = new Date();
  const expiresAt = new Date(subscription.expires_at);
  
  if (now < expiresAt) return null;
  
  const diffTime = now.getTime() - expiresAt.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  
  const remaining = 30 - diffDays;
  return remaining >= 0 ? remaining : 0;
}

module.exports = {
  getSubscriptionLifecycle,
  getDaysUntilLock
};