# AcademyOs Exam Tracker

A standalone online MCQ exam portal built with Node.js, Express, MySQL, Sequelize, EJS, JWT, and bcrypt.

## Features

- Admin and student login with JWT cookies.
- One active session per student. A new student login invalidates older sessions.
- Admin dashboard with total students, tests, and submitted attempts.
- Student creation with class/session history.
- MCQ test creation with four options and correct answer.
- Student exam flow with randomized questions, timer, manual submit, auto-submit on timeout, and tab-switch warnings.
- Result tracking with answer JSON, score, timestamps, status, and warning count.
- Academic promotion that creates a new session and inserts new `StudentClasses` records without overwriting history.
- Full student delete flow that removes `Results`, `StudentClasses`, `Sessions`, and then the `Users` row inside a transaction.
- Sequelize foreign keys use `ON DELETE CASCADE` for related records.

## Setup

1. Install Node.js and npm on the server.
2. Create a MySQL database, for example `exam_portal`.
3. Copy `.env.example` to `.env` and update the database credentials and `JWT_SECRET`.
   The app accepts either `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` or Hostinger's `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` names.
4. Install dependencies:

```bash
npm install
```

`npm install` does not connect to MySQL. The database is required only when starting the server or running the seed script.

5. Start the app:

```bash
npm start
```

The app creates tables, the first academic session, and the first admin login automatically on startup. Students and tests can be created from the admin UI.

The app runs from the single entry file `server.js`.

## Initial Admin Login

- Admin: `ADMIN001` / `Admin@123`

Change `SEED_ADMIN_PASSWORD` in the Hostinger environment before first startup on a real server.

## Hostinger Notes

- Upload the project folder to your Node.js app directory.
- Set the startup file to `server.js`.
- Configure environment variables in Hostinger or upload a protected `.env`.
- Run `npm install`. The first `npm start` creates tables and the initial admin login automatically.
- Ensure the MySQL user has permission to create tables and foreign keys.

## Routes

### Admin

- `POST /admin/student`
- `DELETE /admin/student/:id`
- `POST /admin/student/:id/delete` for HTML form submissions
- `POST /admin/test`
- `GET /admin/results`
- `POST /admin/promote`

### Student

- `POST /login`
- `GET /student/tests`
- `POST /student/start-test/:id`
- `POST /student/submit-test/:id`
- `GET /student/result/:id`

## Project Structure

```text
config/          Sequelize connection
controllers/     Auth, admin, and student business logic
middleware/      JWT auth and role guards
models/          Sequelize models and associations
public/          CSS and browser JavaScript
routes/          Express route files
seeders/         Seed script
utils/           Basic logger
views/           EJS templates
server.js        Single app entry file
```
