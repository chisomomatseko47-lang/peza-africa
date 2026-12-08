-- The old "Find Work" page and its tables are replaced by PEZA Opportunities
-- (migration 0018). The legacy tables only ever held demo rows from 0001_seed.
-- Approved for removal by the project owner on 7 Dec 2026.
drop table if exists job_applications;
drop table if exists jobs;
