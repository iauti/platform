-- IAUTI Platform: new project keys start with ipk_ (was aop_). Existing aop_ keys stay valid:
-- keys are looked up by exact value, and the API accepts both prefixes.
alter table ops.projects
  alter column public_key set default 'ipk_' || encode(extensions.gen_random_bytes(18), 'hex');
