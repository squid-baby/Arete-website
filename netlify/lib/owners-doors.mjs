// Who can open the owners page, and what its agent door is called. The owners
// have their own password and agent key: the staff password and the shop's
// agent key do not work here.
import { passwordDoor } from "./shop-auth.mjs";
import { handleToolPage } from "./shop-admin-http.mjs";
import { handleMcpRequest } from "./shop-mcp.mjs";

const ownersDoor = passwordDoor({ role: "owner", passwordKey: "OWNERS_PASSWORD", cookie: "arete_owners", path: "/.netlify/functions/owners" });
const SERVER = { name: "arete-owners", title: "Areté owners' weekly round-up", keyName: "OWNERS_AGENT_KEY", instructions: "Private weekly numbers, to-dos and round-up notes for Areté's two owners. Call read_me_first before anything else. Money is in cents. A missing number is unknown, not zero. Never put these numbers in a public place, such as the website's repository." };

export const handleOwnersPage = (request, { owners, env, now }) => handleToolPage(request, { door: ownersDoor, run: owners.run, env, now });
export const handleOwnersMcp = (request, { owners, env }) => handleMcpRequest(request, { admin: owners, env, server: SERVER });
