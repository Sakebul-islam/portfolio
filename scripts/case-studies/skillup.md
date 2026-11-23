## The problem

Online courses usually connect two groups with very different needs: students who want to find a class, pay and keep track of their work, and teachers who want to publish classes and see how their students are doing. On top of that, someone has to decide who is allowed to teach and which classes go live.

SkillUP is a full MERN learning platform built around those three roles — student, teacher and admin — each with its own dashboard, plus real card payments.

## My role

Solo, end to end: the React front end, the Express + MongoDB API, authentication, Stripe payments and deployment (front end on Netlify, API deployed separately).

## How it works

- **Students** browse approved classes, open a class, pay by card and enroll. Their dashboard lists enrolled classes, the assignments for each one, a submit form and a place to leave feedback.
- **Teachers** apply through a "Teach on SkillUP" form. Once approved, they add classes, update or delete them, create assignments and follow each class's progress.
- **Admins** review teacher applications, approve or reject classes, and promote users to admin.
- **The home page** is driven by live data: featured classes (the four most-enrolled approved classes), top teachers by total enrollment, student feedback, and site-wide stats for users, classes and enrollments.

## Key decisions

### 1. Firebase for sign-in, my own API for permissions

Firebase handles registration, email/password login and Google sign-in, so I didn't have to build password storage. After sign-in the client calls my API's `/jwt` endpoint, which sets a 15-day JWT in an **httpOnly cookie** (secure and `SameSite=None` in production, since the front end and API live on different domains). Protected routes go through a `verifyToken` middleware, so the token is never readable from JavaScript.

### 2. Stripe Payment Intents for card payments

The API creates a Payment Intent and returns only its client secret; the card form on the page (Stripe Elements) confirms the payment directly with Stripe, so card details never touch my server. After a successful payment the API records it and increases the class's enrollment count.

### 3. Let MongoDB do the ranking

Rankings are computed in the database with aggregation pipelines instead of in JavaScript: featured classes are `$match` (approved) → `$sort` (by enrollments) → `$limit: 4`, and the top teachers are a `$group` that sums enrollments per teacher.

### 4. TanStack Query for server state

Dashboards read and update a lot of server data. TanStack Query handles caching, loading states and refetching after a change, so pages stay in sync without hand-written fetch logic.

## Stack

React 18 with Vite, React Router, TanStack Query, React Hook Form, Tailwind CSS with daisyUI and Flowbite, Swiper and AOS on the front end; Node.js, Express, MongoDB, JWT and Stripe on the back end; Firebase Authentication.

## Results

- A working, deployed platform with three complete role-based flows and real (test-mode) card payments.
- Public, data-driven home page sections that update themselves as classes get enrollments.

## What I'd do differently

Looking back at this code with more experience, these are the changes I'd make first:

- **Take prices from the database, not the browser.** The payment endpoint receives the price from the client; it should look the class up and charge its stored price.
- **Confirm payments on the server.** Enrollment should be recorded from a Stripe webhook (or after checking the Payment Intent's status), not from a request the client sends after paying.
- **Check roles, not just logins.** Some teacher and admin endpoints only check that a user is signed in (and a few check nothing); each should verify the user's role.
- **Use atomic updates.** The enrollment count is read and then written back; MongoDB's `$inc` does it in one safe step.
- **Join in the database.** Top teachers are looked up one by one after the aggregation; a `$lookup` stage would do it in a single query.
