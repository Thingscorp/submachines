# Notion source: Submachines page, fetched 2026-11-23

Workspace: Thingscorp (Notion, russ@thingscorp.com). Page: Projects database row, https://app.notion.com/p/32bc05897b30819bbbe5fa0807602d9b , last edited 2026-03-22T03:47Z per the fetch. Raw fetch text below, unedited.

```
Here is the result of "fetch" for the Page with URL https://app.notion.com/p/32bc05897b30819bbbe5fa0807602d9b as of 2026-03-22T03:47:19.845Z:
<page url="https://app.notion.com/p/32bc05897b30819bbbe5fa0807602d9b" icon="🚢">
<ancestor-path>
<parent-data-source url="collection://76c74633-d0a2-483e-9e40-93e1654dbf76" name="Projects"/>
<ancestor-2-database url="https://app.notion.com/p/b08c4e754da24befb799e68ef432e038" title="Projects"/>
</ancestor-path>
<properties>
{"Category":"ThingsCorp","Notes":"Browser-based boat/submarine game","Project":"Submachines","Project ID":"PRJ-4","Status":"Prototype","Tech Stack":"HTML5 Canvas, Vanilla JavaScript","url":"https://app.notion.com/p/32bc05897b30819bbbe5fa0807602d9b"}
</properties>
<iconMetadata>{"type":"emoji","emoji":"🚢"}</iconMetadata>
<content>
## To-Do

- [ ] Copy game code from work PC archive
- [ ] Review physics engine
- [ ] Modernize to a framework (Phaser, PixiJS?)

## Notes

Canvas game with boat/submarine physics — jet controls, velocity, buoy deployment. 3 Sketch design files.
</content>
</page>

<parent-data-source-schema url="collection://76c74633-d0a2-483e-9e40-93e1654dbf76">
The SQLite table definition for this page's parent data source. Use these column names and option values to set this page's properties, create sibling pages, or query the data source.
These columns are read-only, so don't set them: "Project ID".
<sqlite-table>
CREATE TABLE IF NOT EXISTS "collection://76c74633-d0a2-483e-9e40-93e1654dbf76" (
	url TEXT UNIQUE,
	createdTime TEXT, -- ISO-8601 datetime string, automatically set. This is the canonical time for when the page was created.
	"Notes" TEXT,
	"Category" TEXT, -- one of ["ThingsCorp", "Hubzz", "Client Work", "Personal Brand"]
	"Status" TEXT, -- one of ["Active", "Prototype", "Design", "Concept", "Inactive", "Archived"]
	"Project ID" INTEGER,
	"Tech Stack" TEXT,
	"Project" TEXT
)
</sqlite-table>
</parent-data-source-schema>
```
