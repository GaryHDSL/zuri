# SADC Loads & Trips — implementation notes

## Current branch
`feature/sadc-loads-trips`

## Files
- `loads-trips.html`: responsive front-end preview using Zuri's existing navy/gold visual language.
- `database/sadc-loads-trips.sql`: MySQL schema draft for member accounts, listings, enquiries and abuse reports.

## Current preview capabilities
- Browse example load, truck and return-load cards.
- Filter by origin, destination, truck type, keyword and loading date.
- Mixed rate visibility is represented: public cards do not include freight rates; rate/enquiry actions show a membership notice.
- Post-load / list-truck form layout is present as a non-persistent preview.
- Sample cards are explicitly labelled illustrative; they are not real loads or confirmed availability.

## Not live yet
This repository preview does not yet have production authentication, database connectivity, server-side rate authorization, file/document verification, listing moderation, notifications, or persistent posting. Do not publish this page as a functioning marketplace until those services are implemented and tested.

## PHP/MySQL production work required
1. Confirm the hosting PHP version, MySQL database and credentials through the hosting control panel; do not commit credentials.
2. Implement registration, email verification, login/logout and password reset using PHP password hashing.
3. Implement PDO-backed listing APIs with ownership checks and CSRF protection.
4. Enforce rate privacy on the server: public listing responses must omit rate columns; only approved authenticated members may request rates.
5. Add admin moderation, listing expiry, reporting, audit logs and notification emails.
6. Replace sample cards with database results and test unauthorized access, mobile usability and cross-border date/currency handling.

## Brand/contact
Zuri Logistics Group · https://zurilogisticsgroup.co.za · sales@zurilogisticsgroup.co.za · WhatsApp +27 63 836 6355.
