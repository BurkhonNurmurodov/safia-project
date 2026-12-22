/* The number a checklist task is PRINTED with — its id, except where a plant's
 * own list numbers it otherwise. «Nuqsonlar» is the Uchtepa checklist's 14th
 * task (the operator, 2026-12-22) while its id is 17: 14–16 are the Almaty
 * plant's own tasks. The server's twin is `leader_tasks.TASK_NO`; change both
 * together. Never use it as a key — only as text. */
const TASK_NO = { 17: 14 };

export const taskNo = (id) => TASK_NO[id] ?? id;
