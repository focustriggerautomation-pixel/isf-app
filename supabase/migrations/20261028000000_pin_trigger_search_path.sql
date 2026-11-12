-- Pin the search path of the timestamp triggers (database linter 0011,
-- "function_search_path_mutable"). They reference only built-ins and the
-- schema-qualified auth.uid(), so an empty path changes nothing they do and
-- stops a caller's search_path from redirecting what they resolve.
alter function app.touch_row() set search_path = '';
alter function app.touch_draft() set search_path = '';
alter function app.touch_inbox_read() set search_path = '';
