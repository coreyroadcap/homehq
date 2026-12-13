-- Tasks can belong to a house project and carry a deadline.
-- project_id: the house project a top-level task is part of (subtasks follow their parent). Clearing a project keeps its tasks.
-- due_date: household-local 'YYYY-MM-DD' the task should be done by, separate from the week it is planned into.
alter table tasks add column project_id text references house_projects (id) on delete set null;
alter table tasks add column due_date text check (due_date is null or length(due_date) = 10);

create index tasks_project on tasks (project_id);
