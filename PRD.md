# hangout — Product Requirements Document (PRD)

**Product Type:** Lightweight Public Google Meet meet Directory  
**Platform:** Web Application  
**Version:** 1.0 — MVP  
**Status:** Proposed  
**Primary Stack:** HTML, CSS, Vanilla JavaScript, Supabase

---

# 1. Product Overview

## 1.1 What is hangout ?

hangout is a lightweight, community-driven website where people can discover, share, and join publicly shared Google Meet meets.

The platform serves as a centralized directory for people who want to connect with others through different interests and activities.

Users can publish their own Google Meet links, organize them under predefined categories, and make them discoverable to other visitors.

Other users can browse available meets, find something interesting, and join directly through the original Google Meet link.

The platform does not provide its own video conferencing infrastructure. Google Meet remains responsible for the actual meetings, while hangout focuses entirely on discovery, sharing, and accessibility.

**Core concept:**

> A little corner of the internet where strangers meet.

## 1.2 The Problem

Finding people to study with, code with, play games with, or simply talk to often requires joining multiple communities, searching through social media groups, or asking around.

There is no simple, centralized place within this product concept where people can discover publicly shared Google Meet sessions based on their interests.

Creating a meeting is already easy. Finding people to join one is the more interesting problem.

hangout addresses this by making public meeting discovery simple and accessible.

## 1.3 Product Vision

Create a simple online destination where anyone can discover conversations and connect with other people without requiring an account, complicated onboarding, or unnecessary social features.

The experience should feel accessible, spontaneous, and community-driven.

The platform should prioritize:

- Accessibility over registration.
- Discovery over social networking.
- Simplicity over feature complexity.
- Real interactions over artificial engagement.
- Lightweight performance over unnecessary technology.

---

# 2. Product Goals and Non-Goals

## 2.1 Primary Goals

1. Allow anyone to publish a Google Meet link without creating an account.
2. Allow visitors to discover publicly shared meets through categories.
3. Make joining a meet as simple as clicking a button.
4. Provide a lightweight and straightforward publishing experience.
5. Create a recognizable visual identity inspired by the old internet.
6. Keep the platform inexpensive, maintainable, and easy to extend.

## 2.2 Non-Goals

The platform is NOT intended to become:

- A replacement for Google Meet.
- A video conferencing application.
- A social networking platform.
- A messaging application.
- A community management system.
- A user-profile or identity management platform.
- A scheduling or calendar management application.
- A full-fledged Discord or Reddit alternative.

These are outside the product's intended direction.

**Important product boundary:** hangout only handles meeting discovery and sharing. All video, audio, participant management, and meeting permissions remain under Google Meet.

---

# 3. Target Audience

The platform is intended for people looking for spontaneous or interest-based online interactions.

## 3.1 Primary Audience

Students, developers, gamers, and individuals who want to connect with others through casual online meetings.

## 3.2 Initial Categories

The following categories will be available in the MVP.

| Category             | Description                                                                      |
| -------------------- | -------------------------------------------------------------------------------- |
| Study Together       | Students looking for study partners or virtual study sessions.                   |
| Coding Buddies       | Developers looking for coding partners, collaboration, or technical discussions. |
| Meet New People      | People interested in meeting and talking to strangers.                           |
| Gaming               | People looking for gaming friends or gaming-related conversations.               |
| Casual Conversations | People who simply want to talk about anything.                                   |

Categories should be predefined rather than user-created.

This keeps discovery organized and prevents unnecessary category fragmentation.

---

# 4. Core User Experience

The product revolves around two primary actions:

1. Publish a meet.
2. Discover and join a meet.

No account registration should be required for either action.

## 4.1 Visitor Experience

A typical visitor should be able to:

1. Open the website.
2. Immediately understand what hangout does.
3. Browse available meeting categories.
4. Explore recently published meets.
5. Search or filter meets based on interest.
6. Open a meet listing.
7. Click Join.
8. Be redirected to the original Google Meet link.

The experience should not require registration, profile creation, or unnecessary navigation.

## 4.2 meet Publisher Experience

A person who wants to share a meeting should be able to:

1. Open hangout .
2. Click the Create meet button.
3. Enter a meet title.
4. Select a category.
5. Optionally provide a short description.
6. Paste an existing Google Meet link.
7. Select the meet's availability duration.
8. Publish the meet.
9. Receive confirmation that the meet is published.

The meet should immediately become discoverable after successful publication.

---

# 5. Functional Requirements

## 5.1 Homepage

The homepage is the primary entry point of hangout .

It should communicate the product's purpose without requiring visitors to explore multiple pages.

### Required Elements

**A. Navigation**

- hangout logo or wordmark.
- Explore link.
- Create meet button.
- Minimal navigation structure.

No login or registration buttons.

**B. Hero Section**

Suggested headline:

"Find your people."

Suggested supporting text:

"Discover public conversations, meet new people, and join meets that interest you."

Primary actions:

- Explore meets.
- Create a meet.

The hero should be visually distinctive without becoming oversized or taking too much space.

**C. Categories Section**

Display the predefined categories:

- Study Together.
- Coding Buddies.
- Meet New People.
- Gaming.
- Casual Conversations.

Each category should have a recognizable icon or small visual element.

Selecting a category should filter the meet listings.

**D. Discover meets Section**

Display recently published meets.

Each meet listing should contain:

- meet title.
- Category.
- Short description, if provided.
- Publication time.
- Join button.

Listings should prioritize readability and clear information hierarchy.

**E. Footer**

Include:

- About hangout .
- Basic usage information.
- Community guidelines.
- Report or contact information.
- Simple copyright notice.

Avoid unnecessary footer links.

---

## 5.2 Create meet

This is one of the most important features of the application.

The publishing process should be short and straightforward.

### Required Fields

| Field            | Requirement                                        |
| ---------------- | -------------------------------------------------- |
| meet Title       | Required. Maximum 60 characters.                   |
| Category         | Required. Choose from predefined categories.       |
| Description      | Optional. Maximum 160 characters.                  |
| Google Meet Link | Required. Must be a valid Google Meet URL.         |
| Availability     | Required. Choose a predefined expiration duration. |

### Publishing Flow

1. User clicks Create meet.
2. A simple form appears.
3. User fills in the required information.
4. Client-side validation checks the submitted values.
5. Server-side validation verifies the submission.
6. The meet is saved to Supabase.
7. A success confirmation appears.

### Important Design Decision

The initial version will support manual Google Meet link submission only.

The user creates a meeting through Google Meet, copies its link, and pastes it into hangout .

Direct Google Meet creation through hangout is not part of the MVP because it introduces Google OAuth authentication, additional API requirements, and a more complicated publishing flow.

The product should first validate whether people actually want to discover and share public meeting meets.

Direct meeting creation can be reconsidered in a future version if there is sufficient demand.

---

## 5.3 meet Discovery

meet discovery is the central product experience.

Visitors should be able to find relevant meets without navigating complicated menus.

### Required Features

**A. Recent meets**

Display meets ordered by publication time, newest first.

**B. Category Filtering**

Allow visitors to select a category and display only meets belonging to that category.

**C. Search**

Allow visitors to search using meet titles and descriptions.

Search should be simple and client-friendly for the initial dataset.

**D. Empty States**

If there are no available meets in a category, display a friendly message.

Example:

"No meets here yet. Be the first to share one!"

Provide a Create meet action.

**E. meet Expiration**

meets should automatically stop appearing in public discovery after their expiration time.

Expired records can remain in the database temporarily for operational purposes but should not be publicly discoverable.

---

## 5.4 meet Listing

Each published meet should be represented by a simple card or listing.

### Required Information

- meet title.
- Category label.
- Description.
- Publication timestamp.
- Join action.

### Join Behavior

When a visitor clicks Join:

- Open the original Google Meet URL.
- Use a new browser tab.
- Do not attempt to embed Google Meet inside hangout .

Google Meet may still require the visitor to sign in or request permission to enter the actual meeting.

hangout cannot guarantee that a user will be admitted into a meeting.

---

## 5.5 meet Management Without Accounts

Since the platform does not require authentication, publishing should not create permanent user accounts.

However, publishers should have a way to manage their own listings.

For the MVP, use a private management token generated during publication.

Requirements:

- Generate a unique, secure management token for each meet.
- Provide the publisher with a private management URL.
- Allow the publisher to delete their meet through that URL.
- Do not expose management tokens in public meet listings.
- Store only a securely hashed management token server-side.

This provides basic meet management without introducing registration.

The private management URL should be shown immediately after successful publication. Users should be advised to save it because hangout will not provide account-based recovery.

---

## 5.6 Moderation and Basic Protection

An authentication-free platform needs basic protection against misuse.

The MVP should include:

**A. Google Meet URL Validation**

Only accept legitimate Google Meet URLs.

**B. meet Reporting**

Allow visitors to report suspicious or inappropriate listings.

A simple report action should collect:

- meet identifier.
- Reason for reporting.
- Optional additional information.

**C. Spam Prevention**

Implement:

- Server-side validation.
- Submission rate limiting.
- Basic duplicate submission prevention.
- Honeypot or lightweight bot protection.
- Reasonable field length restrictions.

**D. Expiration**

Automatically hide expired meets.

**E. Moderation**

Provide a simple administrative mechanism for reviewing reported meets and removing inappropriate listings.

An authentication-free visitor experience does not mean the backend or moderation system should be publicly writable without protection.

---

# 6. Google Meet Integration

## 6.1 MVP Integration

hangout will not create or host Google Meet meetings directly.

Instead, users will provide an existing Google Meet link.

Supported workflow:

Google Meet → Create Meeting → Copy Link → hangout → Publish meet.

The platform validates the submitted URL and stores it.

## 6.2 Future Possibility

Direct Google Meet creation may be explored later through Google's supported APIs.

However, this would require Google account authorization and appropriate API permissions.

It should remain outside the initial implementation scope.

---

# 7. Design Direction

## 7.1 Overall Visual Identity

**Design concept: Old Internet Nostalgia Meets Modern Usability.**

hangout should feel like a small community website from the early days of the internet, when websites were simple, expressive, and built around shared interests.

The visual direction should draw inspiration from:

- Early internet community directories.
- Classic web portals.
- Old-school online forums.
- Personal websites.
- Retro internet illustrations.
- Early 2000s digital culture.

However, the objective is not to recreate an outdated website.

Instead, combine the personality and visual character of older websites with the readability, responsiveness, and usability expected from modern web applications.

The result should feel nostalgic without sacrificing functionality.

## 7.2 Design Principles

**A. Lightweight First**

Avoid unnecessary visual effects and large assets.

The website should load quickly, even on slower internet connections.

**B. Personality Over Generic SaaS**

Avoid making hangout look like a typical startup dashboard.

It should feel like an actual internet community destination.

**C. Simple Navigation**

Visitors should immediately understand where to find meets and how to publish one.

**D. Functional Nostalgia**

Retro design elements should contribute to the identity rather than interfere with usability.

**E. Content First**

meet listings and categories should remain the most important visual elements.

---

## 7.3 Visual Language

### Color Palette

The primary direction is a white and neutral interface.

| Element              | Suggested Color |
| -------------------- | --------------- |
| Main Background      | `#FFFFFF`       |
| Primary Text         | `#171717`       |
| Secondary Text       | `#737373`       |
| Borders              | `#E5E5E5`       |
| Secondary Background | `#F7F7F5`       |
| Primary Accent       | `#5558D9`       |
| Subtle Highlight     | `#F0F0FF`       |

The accent color can be adjusted during implementation.

Use colors consistently rather than introducing a different visual theme for every category.

### Typography

Typography should combine modern readability with a subtle retro character.

Suggested fonts:

- Geist.
- Inter.
- Space Grotesk.

A monospace font may be used selectively for timestamps, metadata, small labels, and decorative details.

Avoid excessive font combinations.

### Layout

- White background.
- Clear content hierarchy.
- Generous but controlled whitespace.
- Simple rectangular or slightly rounded cards.
- Thin borders.
- Minimal shadows.
- Compact navigation.
- Responsive layouts.

Avoid excessive pill-shaped components and oversized dashboard-style cards.

### Icons and Illustrations

Use authentic-looking visual assets inspired by the early internet.

Possible elements:

- Pixel-inspired icons.
- Retro computer illustrations.
- Small decorative web graphics.
- Classic internet symbols.
- Simple category illustrations.

Pinterest can serve as a visual inspiration and reference source.

However, actual assets should be sourced from appropriately licensed collections, public-domain resources, or original artwork.

Do not directly copy copyrighted Pinterest images.

---

## 7.4 Homepage Design Direction

The homepage should follow this visual hierarchy:

1. Minimal navigation.
2. Short, memorable hero section.
3. Primary Create meet action.
4. Category navigation.
5. Discover meets listings.
6. Simple footer.

The hero should not dominate the entire screen.

Visitors should be able to see actual meet listings without excessive scrolling.

The homepage should feel like a directory rather than a marketing landing page.

### meet Card Direction

meet cards should be information-focused.

Suggested visual arrangement:

- Small category icon.
- meet title.
- Short description.
- Category label.
- Publication time.
- Clearly visible Join action.

Avoid unnecessary statistics, engagement counters, profile avatars, or social media interactions.

---

# 8. Technical Architecture

## 8.1 Technology Stack

Keep the implementation intentionally simple.

| Layer              | Technology                                              |
| ------------------ | ------------------------------------------------------- |
| Structure          | HTML5                                                   |
| Styling            | CSS3                                                    |
| Interactions       | Vanilla JavaScript                                      |
| Database           | Supabase PostgreSQL                                     |
| Backend Operations | Supabase Edge Functions or secure server-side endpoints |
| Hosting            | Vercel or another suitable static hosting provider      |
| Version Control    | Git and GitHub                                          |

No frontend framework is necessary for the MVP.

Do not introduce React, Next.js, or other frameworks unless the project's actual requirements eventually justify them.

## 8.2 Architecture Overview

The frontend should remain a lightweight static web application.

Supabase will handle persistent meet data.

Server-side operations should handle sensitive actions, such as:

- meet creation validation.
- Management token verification.
- meet deletion.
- Report submission.
- Rate limiting.

The frontend should never contain service-role keys or other privileged credentials.

## 8.3 Suggested Database Structure

### Table: meets

| Column                | Type        | Description                     |
| --------------------- | ----------- | ------------------------------- |
| id                    | UUID        | Unique meet identifier          |
| title                 | TEXT        | meet title                      |
| description           | TEXT        | Optional meet description       |
| category              | TEXT        | Predefined category             |
| meet_url              | TEXT        | Google Meet URL                 |
| management_token_hash | TEXT        | Hashed private management token |
| created_at            | TIMESTAMPTZ | Publication timestamp           |
| expires_at            | TIMESTAMPTZ | meet expiration timestamp       |

### Table: reports

| Column     | Type        | Description              |
| ---------- | ----------- | ------------------------ |
| id         | UUID        | Unique report identifier |
| meet_id    | UUID        | Associated meet          |
| reason     | TEXT        | Report reason            |
| details    | TEXT        | Optional details         |
| created_at | TIMESTAMPTZ | Report timestamp         |

Use appropriate indexes for:

- meet expiration.
- Publication time.
- Category.
- meet lookup.

Apply database policies and server-side authorization carefully. Public visitors should only have access to the intended public meet data.

Management token hashes must never be returned through public meet queries.

---

# 9. Non-Functional Requirements

## 9.1 Performance

- Keep the frontend lightweight.
- Avoid unnecessary JavaScript dependencies.
- Optimize images and illustrations.
- Avoid large background videos or animations.
- Load only the information needed for meet discovery.
- Ensure acceptable performance on mobile devices.

## 9.2 Responsiveness

The website must work on:

- Desktop.
- Laptop.
- Tablet.
- Mobile devices.

The primary user experience should remain consistent across screen sizes.

## 9.3 Accessibility

- Readable typography.
- Sufficient color contrast.
- Keyboard-accessible navigation.
- Visible focus states.
- Proper semantic HTML.
- Accessible form labels and error messages.

## 9.4 Reliability

- Handle failed submissions gracefully.
- Display clear loading and success states.
- Prevent invalid meet submissions.
- Handle expired and unavailable meets.
- Avoid displaying meets that are no longer eligible for discovery.

---

# 10. MVP Scope

The MVP should focus exclusively on proving that people are willing to share and discover Google Meet meets through a centralized directory.

### Must Have

- [ ] Minimal homepage.
- [ ] Five predefined categories.
- [ ] meet publishing form.
- [ ] Google Meet URL validation.
- [ ] meet listings.
- [ ] Category filtering.
- [ ] Basic meet search.
- [ ] Direct Google Meet joining.
- [ ] meet expiration.
- [ ] Private meet deletion link.
- [ ] Basic reporting.
- [ ] Basic spam protection.
- [ ] Responsive interface.
- [ ] Supabase database integration.

### Not Included in MVP

- [ ] User registration.
- [ ] User profiles.
- [ ] Social following.
- [ ] Likes and reactions.
- [ ] Comments.
- [ ] Private messaging.
- [ ] Built-in video conferencing.
- [ ] Meeting recording.
- [ ] Calendar integration.
- [ ] Direct Google Meet creation.
- [ ] AI recommendations.
- [ ] Complex analytics dashboard.
- [ ] User-generated categories.
- [ ] Real-time participant tracking.
- [ ] In-app notifications.

These features should not be introduced simply because they are technically possible.

---

# 11. Suggested Implementation Phases

## Phase 1 — Foundation

Objective: Establish the visual identity and basic website structure.

Tasks:

- Set up HTML, CSS, and Vanilla JavaScript.
- Establish the design system.
- Build the navigation.
- Build the homepage hero.
- Implement category navigation.
- Create responsive meet listing layouts.
- Prepare reusable UI components.

Deliverable: A complete static interface with realistic sample meet data.

## Phase 2 — Core Functionality

Objective: Make the directory functional.

Tasks:

- Set up Supabase.
- Create the meets table.
- Implement meet publishing.
- Validate Google Meet URLs.
- Retrieve published meets.
- Implement category filtering.
- Implement search.
- Implement direct joining.
- Implement meet expiration.

Deliverable: Users can publish, discover, and join meets.

## Phase 3 — Basic Protection

Objective: Make public publishing reasonably safe.

Tasks:

- Implement private management links.
- Implement meet deletion.
- Add report functionality.
- Add submission rate limiting.
- Add server-side validation.
- Configure database access policies.
- Test malicious and invalid submissions.

Deliverable: A functional directory with basic abuse prevention.

## Phase 4 — Testing and Deployment

Objective: Prepare the platform for actual users.

Tasks:

- Test desktop and mobile layouts.
- Test meet publishing and deletion.
- Test expiration behavior.
- Test invalid links.
- Test empty categories.
- Test search and filtering.
- Verify security rules.
- Deploy the application.

Deliverable: Publicly accessible hangout MVP.

---

# 12. Success Metrics

The initial success of hangout should be measured through actual usage rather than unnecessary engagement metrics.

Suggested indicators:

| Metric            | What It Measures                               |
| ----------------- | ---------------------------------------------- |
| Published meets   | Whether people are willing to share meetings   |
| meet Join Clicks  | Whether visitors find meets interesting        |
| Active Listings   | Whether the directory has discoverable content |
| Category Activity | Which communities attract the most interest    |
| Expired Listings  | How quickly published meets become unavailable |
| Reported meets    | Whether moderation is keeping up with misuse   |

The most important early indicators are:

1. People publish meets.
2. Other people discover those meets.
3. Visitors click Join.

These three behaviors validate the core concept.

---

# 13. Future Development Direction

Future development should be based on actual user behavior and feedback.

Potential improvements may include:

**A. Better meet Discovery**

- More refined category filters.
- Improved search.
- Optional sorting by popularity or recency.

**B. meet Availability**

- More flexible expiration durations.
- Better expired-meet handling.
- Optional publisher-controlled availability.

**C. Community Quality**

- Improved reporting.
- Better spam prevention.
- Basic moderation tools.

**D. Direct Google Meet Creation**

Explore Google-supported meeting creation APIs if users demonstrate a genuine need to create meetings directly from hangout .

This should not compromise the authentication-free publishing and discovery experience.

Future improvements must preserve the original product identity.

---

# 14. Product Guardrails

These rules should guide all future development decisions.

1. **Keep it lightweight.** Do not introduce unnecessary frameworks, services, or dependencies.

2. **No mandatory authentication.** The core experience must remain accessible without creating an account.

3. **Keep Google Meet external.** hangout is a discovery directory, not a conferencing application.

4. **Prioritize discovery.** Categories, meet listings, and joining should remain the primary experience.

5. **Avoid social media features.** Do not turn the product into a social network.

6. **Preserve the visual identity.** Maintain the old-internet-inspired aesthetic while keeping modern usability.

7. **Build only what solves a real problem.** Every feature must have a clear relationship with the product's central purpose.

8. **Start small and validate.** Do not build hypothetical features before the core experience is tested.

9. **Protect the community.** Authentication-free access must still have reasonable moderation and abuse prevention.

10. **Do not overengineer.** Prefer the simplest reliable implementation that fulfills the requirement.

---

# 15. Final Product Definition

hangout is a lightweight, authentication-free public directory for discovering and sharing Google Meet meets.

It brings people together through shared interests by providing a simple place to publish meeting links, explore categories, and join conversations.

Its visual identity draws inspiration from the old internet: simple community portals, nostalgic graphics, and the feeling of discovering interesting corners of the web.

Its technical foundation remains intentionally minimal: HTML, CSS, Vanilla JavaScript, and Supabase.

It does not attempt to replace existing communication platforms or become another social network.

It simply makes finding people to talk to easier.

**The product's central experience:**

**Discover → Find a meet → Join.**

**The product's central philosophy:**

_The internet used to feel like a place to discover people and communities. hangout brings a little of that feeling back._

"A lightweight, frictionless Google Meet discovery platform where anyone can share, discover, and join public conversations without accounts, unnecessary steps, or barriers."
