import { Database } from "@relate/relate";

// Open (or create) the persistent Relate database file
const db = Database.open("./envy-cam.rl");
const conn = db.connect();

// Clear old demo nodes if re-running so data doesn't duplicate
conn.query("MATCH (n) DETACH DELETE n");

// Create connected CCTV nodes and relationships
conn.query(`
  CREATE (u:User {name: 'Harman', role: 'Owner'})
  CREATE (c1:Camera {id: 'cam-01', device: 'Old Android Phone', status: 'Online'})
  CREATE (z1:Zone {name: 'Front Door'})
  CREATE (e1:Event {type: 'Motion Detected', timestamp: '2026-12-03T20:57:00Z', confidence: 0.94})
  CREATE (a1:Alert {channel: 'Push Notification', acknowledged: false})
  CREATE (u)-[:OWNS]->(c1)
  CREATE (c1)-[:MONITORS]->(z1)
  CREATE (c1)-[:DETECTED]->(e1)
  CREATE (e1)-[:TRIGGERED]->(a1)
`);

// Query the connected graph to verify it works
const result = conn.query(`
  MATCH (u:User)-[:OWNS]->(c:Camera)-[:MONITORS]->(z:Zone),
        (c)-[:DETECTED]->(e:Event)-[:TRIGGERED]->(a:Alert)
  RETURN u.name AS owner, c.device AS camera, z.name AS zone, e.type AS event, a.channel AS alert
`);

console.log("=== ENVY CAM Relate Graph Results ===");
console.table(result.rows);
