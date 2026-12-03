# ENVY CAM
Turn any old smartphone into a smart, connected CCTV camera powered by Relate.

## Use case
Millions of old smartphones sit unused in drawers while home security systems remain expensive and cloud-dependent. **ENVY CAM** turns any old phone into a local CCTV camera (`https://envy-cam-pi.vercel.app/`) and uses **Relate** to map and query relationships between cameras, rooms, detected motion events, alerts, and authorized devices—enabling fast, local context awareness without relying on external database servers.

## How it uses Relate
- **Mode:** `[single file | directory]` *(choose the one you used, e.g., single file)*
- **Why this mode:** Chosen so the entire security event graph, camera topology, and alert history persist locally in a lightweight, portable format with zero cloud database setup.
- **What the graph models:**
  - **Nodes:** `Camera` (old phone devices), `Zone` / `Room` (monitored locations), `Event` (motion or sound detections), `Alert` (triggered notifications), and `User` (authorized viewers).
  - **Relationships:** 
    - `(:Camera)-[:MONITORS]->(:Zone)`
    - `(:Camera)-[:DETECTED]->(:Event)`
    - `(:Event)-[:TRIGGERED]->(:Alert)`
    - `(:User)-[:MONITORS]->(:Camera)`

## Setup and run
### Prerequisites
- `[List your runtime, e.g., Node.js 18+ or Python 3.10+]`
- Relate CLI / library installed (`curl -sSfL https://relatedb.ai | bash` or `irm https://relatedb.ai | iex` on Windows)

### Installation & Execution
1. Clone this repository:
   ```bash
   git clone https://github.com[your-username]/[your-repo-name].git
   cd [your-repo-name]
   ```
2. Install dependencies:
   ```bash
   [e.g., npm install  OR  pip install -r requirements.txt]
   ```
3. Run the application locally:
   ```bash
   [e.g., npm run dev  OR  python app.py]
   ```
4. *(Optional)* Inspect the saved Relate graph directly via CLI:
   ```bash
   relate --database [./path/to/your-store.rl] --read-only "MATCH (n)-[r]->(m) RETURN n, r, m LIMIT 25"
   ```

## Where the data lives
The persistent Relate database store is located at `[./data/envy-cam.rl]` *(update with your exact file or folder path in this repo)* so judges can immediately inspect the recorded camera nodes and event relationships.

## Live Demo
- **Web App:** [https://envy-cam-pi.vercel.app/](https://envy-cam-pi.vercel.app/)
- **Demo Video:** `[Paste your 1–2 minute YouTube/Vimeo demo link here]`
