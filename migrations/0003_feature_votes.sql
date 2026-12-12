-- Feature questionnaire: each signed-in adult's answer to each question, keyed by their Access email.
create table feature_votes (
  id text primary key,
  email text not null check (length(email) between 1 and 320),
  question_id text not null check (length(question_id) between 1 and 60),
  choice text check (choice is null or choice in ('want', 'maybe', 'skip')),
  comment text check (comment is null or length(comment) <= 1000),
  updated_at text not null,
  unique (email, question_id)
);
