function validatePassword(password) {
  if (password.length < 6) return 'Password must be at least 6 characters long.';
  if (password.length > 72) return 'Password is too long (maximum 72 characters).';
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[\W_]/.test(password)) {
    return 'Password must contain at least one uppercase, lowercase, number, and special character.';
  }
  return null;
}

module.exports = {
  validatePassword
};