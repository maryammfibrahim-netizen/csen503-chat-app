**Group chat** (`server/core/groups.js`)
- Does: groups of 3+ members; every member receives each message; offline members catch up.
- How: a group message is **stored once** (`chat_type='group'`) and pushed to each online member; offline members get it through the normal `sync`, exactly once thanks to id de-duplication. Group messages have their own chat key (`g:<id>`), so they never appear in one-to-one chats.
- Limits: members cannot be added or removed after creation; no admin roles.
