/* ========================================================================= */
/* CRITICAL PATH BUILD SCHEDULE DATA (ALL 70 MILESTONES)                     */
/* ========================================================================= */
const SCHEDULE_STAGES = [
  { id: 1, name: "Stage 1: Pre-Construction & Site" },
  { id: 2, name: "Stage 2: Foundation & Underground" },
  { id: 3, name: "Stage 3: Framing, Windows & Roof" },
  { id: 4, name: "Stage 4: Mechanical Rough-Ins" },
  { id: 5, name: "Stage 5: Insulation, Drywall & Exterior" },
  { id: 6, name: "Stage 6: Interior Trim, Cabinets & Tile" },
  { id: 7, name: "Stage 7: MEP Finals, Flooring & Closeout" }
];

const SCHEDULE_MILESTONES = [
  { id: "MS-01", num: 1, stage: 1, title: "Plans Finalized & Engineered", trade: "Architect / Engineer", deps: [], insp: false, col: 0, row: 0 },
  { id: "MS-02", num: 2, stage: 1, title: "Building Permit Approved & Posted", trade: "Permitting / Office", deps: ["MS-01"], insp: false, col: 1, row: 0 },
  { id: "MS-03", num: 3, stage: 1, title: "Temporary Power & Water Set", trade: "Electrician / Plumber", deps: ["MS-02"], insp: false, col: 2, row: 0 },
  { id: "MS-04", num: 4, stage: 1, title: "Portable Toilet & Dumpster Delivered", trade: "Site Services", deps: ["MS-02"], insp: false, col: 2, row: 1 },
  { id: "MS-05", num: 5, stage: 1, title: "Lot Clearing & Rough Grading", trade: "Excavation / Sitework", deps: ["MS-02"], insp: false, col: 2, row: 2 },
  { id: "MS-06", num: 6, stage: 1, title: "Building Pad & Select Fill Compaction", trade: "Excavation / Sitework", deps: ["MS-05"], insp: false, col: 3, row: 1 },
  { id: "MS-07", num: 7, stage: 1, title: "Surveyor Pin / Form Board Staking", trade: "Surveyor", deps: ["MS-06"], insp: false, col: 4, row: 1 },
  { id: "MS-08", num: 8, stage: 1, title: "Culvert / Construction Entrance Installed", trade: "Excavation / Sitework", deps: ["MS-05"], insp: false, col: 3, row: 2 },

  { id: "MS-09", num: 9, stage: 2, title: "Foundation Form Boards & Trenching", trade: "Foundation / Concrete", deps: ["MS-07"], insp: false, col: 5, row: 1 },
  { id: "MS-10", num: 10, stage: 2, title: "Plumbing Rough-In (Underground)", trade: "Plumber", deps: ["MS-09"], insp: false, col: 6, row: 0 },
  { id: "MS-11", num: 11, stage: 2, title: "Plumbing Underground Inspection", trade: "City / County Inspector", deps: ["MS-10"], insp: true, col: 7, row: 0 },
  { id: "MS-12", num: 12, stage: 2, title: "Electrical / Low-Voltage Slab Sleeves", trade: "Electrician", deps: ["MS-09"], insp: false, col: 6, row: 2 },
  { id: "MS-13", num: 13, stage: 2, title: "Vapor Barrier, Rebar & Post-Tension Cables", trade: "Foundation / Concrete", deps: ["MS-11", "MS-12"], insp: false, col: 8, row: 1 },
  { id: "MS-14", num: 14, stage: 2, title: "Pre-Pour Engineer & Municipal Inspection", trade: "Engineer / Inspector", deps: ["MS-13"], insp: true, col: 9, row: 1 },
  { id: "MS-15", num: 15, stage: 2, title: "Concrete Slab Pour & Finish", trade: "Foundation / Concrete", deps: ["MS-14"], insp: false, col: 10, row: 1 },
  { id: "MS-16", num: 16, stage: 2, title: "Post-Tension Cable Stressing & Form Strip", trade: "Foundation / Concrete", deps: ["MS-15"], insp: false, col: 11, row: 1 },
  { id: "MS-17", num: 17, stage: 2, title: "Septic System / Sewer Tie-In Installed", trade: "Septic / Utility", deps: ["MS-16"], insp: true, col: 12, row: 2 },

  { id: "MS-18", num: 18, stage: 3, title: "First-Floor / Main Wall Framing & Sheathing", trade: "Framing Crew", deps: ["MS-16"], insp: false, col: 12, row: 0 },
  { id: "MS-19", num: 19, stage: 3, title: "Second-Floor Joists & Subfloor (If 2-Story)", trade: "Framing Crew", deps: ["MS-18"], insp: false, col: 13, row: 0 },
  { id: "MS-20", num: 20, stage: 3, title: "Roof Trusses / Rafters & Roof Decking", trade: "Framing Crew", deps: ["MS-19"], insp: false, col: 14, row: 0 },
  { id: "MS-21", num: 21, stage: 3, title: "Roof Dry-In (Synthetic Underlayment & Flashing)", trade: "Roofer", deps: ["MS-20"], insp: false, col: 15, row: 0 },
  { id: "MS-22", num: 22, stage: 3, title: "Exterior Housewrap & Window/Door Flashing", trade: "Framing / Siding", deps: ["MS-20"], insp: false, col: 15, row: 1 },
  { id: "MS-23", num: 23, stage: 3, title: "Windows & Exterior Doors Installed", trade: "Framing / Windows", deps: ["MS-22"], insp: false, col: 16, row: 1 },
  { id: "MS-24", num: 24, stage: 3, title: "Cornice, Soffit, Fascia & Exterior Trim", trade: "Cornice / Siding", deps: ["MS-23"], insp: false, col: 17, row: 1 },
  { id: "MS-25", num: 25, stage: 3, title: "Permanent Roofing Installed (Shingle / Metal)", trade: "Roofer", deps: ["MS-21", "MS-24"], insp: false, col: 18, row: 0 },
  { id: "MS-26", num: 26, stage: 3, title: "Fireplace / Flue Box & Venting Installed", trade: "Fireplace / HVAC", deps: ["MS-20"], insp: false, col: 15, row: 2 },

  { id: "MS-27", num: 27, stage: 4, title: "Plumbing Top-Out & Tub/Shower Pans Set", trade: "Plumber", deps: ["MS-23", "MS-25"], insp: false, col: 19, row: 0 },
  { id: "MS-28", num: 28, stage: 4, title: "HVAC Rough-In (Ductwork, Air Handlers & Linesets)", trade: "HVAC", deps: ["MS-23", "MS-25"], insp: false, col: 19, row: 1 },
  { id: "MS-29", num: 29, stage: 4, title: "Electrical Rough-In (Boxes, Wiring & Panel)", trade: "Electrician", deps: ["MS-27", "MS-28"], insp: false, col: 20, row: 0 },
  { id: "MS-30", num: 30, stage: 4, title: "Low-Voltage, Security, Audio & Data Pre-Wire", trade: "Low Voltage / AV", deps: ["MS-29"], insp: false, col: 21, row: 1 },
  { id: "MS-31", num: 31, stage: 4, title: "Gas Piping Rough-In & Pressure Test", trade: "Plumber / Gas", deps: ["MS-27"], insp: false, col: 20, row: 2 },
  { id: "MS-32", num: 32, stage: 4, title: "Frame & MEP All-Trades Rough-In Inspection", trade: "City / County Inspector", deps: ["MS-26", "MS-29", "MS-30", "MS-31"], insp: true, col: 22, row: 1 },

  { id: "MS-33", num: 33, stage: 5, title: "Exterior Siding & Stucco Lath Installed", trade: "Siding / Stucco", deps: ["MS-24", "MS-32"], insp: false, col: 23, row: 0 },
  { id: "MS-34", num: 34, stage: 5, title: "Exterior Masonry (Stone / Brick) Installed", trade: "Mason", deps: ["MS-33"], insp: false, col: 24, row: 0 },
  { id: "MS-35", num: 35, stage: 5, title: "Wall & Attic Insulation (Spray Foam / Batt)", trade: "Insulation", deps: ["MS-32"], insp: false, col: 23, row: 1 },
  { id: "MS-36", num: 36, stage: 5, title: "Insulation / Energy Code Inspection", trade: "Inspector / Energy Rater", deps: ["MS-35"], insp: true, col: 24, row: 1 },
  { id: "MS-37", num: 37, stage: 5, title: "Drywall Hang & Screw-Off", trade: "Drywall", deps: ["MS-36"], insp: false, col: 25, row: 1 },
  { id: "MS-38", num: 38, stage: 5, title: "Drywall Tape, Float, Texture & Sand", trade: "Drywall", deps: ["MS-37"], insp: false, col: 26, row: 1 },
  { id: "MS-39", num: 39, stage: 5, title: "Exterior Paint & Caulk Complete", trade: "Painter", deps: ["MS-33"], insp: false, col: 25, row: 0 },
  { id: "MS-40", num: 40, stage: 5, title: "Garage Doors & Openers Installed", trade: "Garage Door", deps: ["MS-39"], insp: false, col: 26, row: 0 },

  { id: "MS-41", num: 41, stage: 6, title: "Interior Doors, Casing, Baseboards & Crown", trade: "Trim Carpenter", deps: ["MS-38"], insp: false, col: 27, row: 1 },
  { id: "MS-42", num: 42, stage: 6, title: "Staircase Treads, Risers & Balustrade", trade: "Trim Carpenter", deps: ["MS-41"], insp: false, col: 28, row: 0 },
  { id: "MS-43", num: 43, stage: 6, title: "Kitchen, Bath & Utility Cabinets Installed", trade: "Cabinet Installer", deps: ["MS-41"], insp: false, col: 28, row: 1 },
  { id: "MS-44", num: 44, stage: 6, title: "Countertop Laser Template", trade: "Countertop Fabricator", deps: ["MS-43"], insp: false, col: 29, row: 1 },
  { id: "MS-45", num: 45, stage: 6, title: "Interior Prime & Wall/Trim Paint", trade: "Painter", deps: ["MS-42", "MS-43"], insp: false, col: 29, row: 0 },
  { id: "MS-46", num: 46, stage: 6, title: "Countertops Installed (Granite / Quartz)", trade: "Countertop Fabricator", deps: ["MS-44", "MS-45"], insp: false, col: 30, row: 1 },
  { id: "MS-47", num: 47, stage: 6, title: "Shower Waterproofing & Flood Test", trade: "Tile Setter", deps: ["MS-38"], insp: true, col: 27, row: 2 },
  { id: "MS-48", num: 48, stage: 6, title: "Bathroom Wall Tile, Shower Floors & Backsplash", trade: "Tile Setter", deps: ["MS-46", "MS-47"], insp: false, col: 31, row: 1 },
  { id: "MS-49", num: 49, stage: 6, title: "Main Floor Tile / Wood Flooring Installed", trade: "Flooring", deps: ["MS-45", "MS-48"], insp: false, col: 32, row: 1 },

  { id: "MS-50", num: 50, stage: 7, title: "Plumbing Trim-Out (Faucets, Toilets, Sinks, Water Heater)", trade: "Plumber", deps: ["MS-46", "MS-48"], insp: false, col: 32, row: 0 },
  { id: "MS-51", num: 51, stage: 7, title: "Electrical Trim-Out (Devices, Light Fixtures & Fans)", trade: "Electrician", deps: ["MS-45"], insp: false, col: 31, row: 0 },
  { id: "MS-52", num: 52, stage: 7, title: "HVAC Trim-Out (Grilles, Thermostats & Condensers)", trade: "HVAC", deps: ["MS-45"], insp: false, col: 31, row: 2 },
  { id: "MS-53", num: 53, stage: 7, title: "Permanent Power & Gas Meter Release", trade: "Utility / Inspector", deps: ["MS-50", "MS-51", "MS-52"], insp: true, col: 33, row: 0 },
  { id: "MS-54", num: 54, stage: 7, title: "HVAC Start-Up, Airflow Balancing & Commissioning", trade: "HVAC", deps: ["MS-53"], insp: false, col: 34, row: 0 },
  { id: "MS-55", num: 55, stage: 7, title: "Appliances Delivered & Installed", trade: "Appliance Installer", deps: ["MS-49", "MS-50", "MS-51"], insp: false, col: 33, row: 1 },
  { id: "MS-56", num: 56, stage: 7, title: "Frameless Shower Glass & Mirrors Installed", trade: "Glass / Mirror", deps: ["MS-48"], insp: false, col: 32, row: 2 },
  { id: "MS-57", num: 57, stage: 7, title: "Door Hardware, Bath Accessories & Closet Shelving", trade: "Hardware / Closets", deps: ["MS-49"], insp: false, col: 33, row: 2 },
  { id: "MS-58", num: 58, stage: 7, title: "Carpet Installation (Bedrooms / Closets)", trade: "Flooring", deps: ["MS-49", "MS-57"], insp: false, col: 34, row: 1 },
  { id: "MS-59", num: 59, stage: 7, title: "Driveway, Sidewalks & Flatwork Concrete", trade: "Concrete Flatwork", deps: ["MS-34", "MS-40"], insp: false, col: 28, row: 2 },
  { id: "MS-60", num: 60, stage: 7, title: "Final Grading, Swales & Drainage", trade: "Excavation / Sitework", deps: ["MS-59"], insp: false, col: 30, row: 2 },
  { id: "MS-61", num: 61, stage: 7, title: "Irrigation System, Sod & Landscaping", trade: "Landscaper", deps: ["MS-60"], insp: false, col: 34, row: 2 },
  { id: "MS-62", num: 62, stage: 7, title: "Gutters & Downspouts Installed", trade: "Gutter Installer", deps: ["MS-39"], insp: false, col: 27, row: 0 },
  { id: "MS-63", num: 63, stage: 7, title: "Final Paint Touch-Up & Caulking", trade: "Painter", deps: ["MS-55", "MS-56", "MS-57", "MS-58"], insp: false, col: 35, row: 1 },
  { id: "MS-64", num: 64, stage: 7, title: "Construction Final Clean (Interior & Windows)", trade: "Cleaning Crew", deps: ["MS-63"], insp: false, col: 36, row: 1 },
  { id: "MS-65", num: 65, stage: 7, title: "Final Building, MEP & Certificate of Occupancy", trade: "City / County Inspector", deps: ["MS-54", "MS-61", "MS-64"], insp: true, col: 37, row: 1 },
  { id: "MS-66", num: 66, stage: 7, title: "Builder Quality Control Walk & Blue-Tape List", trade: "BIDDISON Homes PM", deps: ["MS-64"], insp: false, col: 37, row: 0 },
  { id: "MS-67", num: 67, stage: 7, title: "Blue-Tape Punchlist Completion", trade: "All Trades", deps: ["MS-66"], insp: false, col: 38, row: 0 },
  { id: "MS-68", num: 68, stage: 7, title: "Homeowner Orientation & Pre-Closing Walkthrough", trade: "Mark / PM / Client", deps: ["MS-65", "MS-67"], insp: false, col: 39, row: 1 },
  { id: "MS-69", num: 69, stage: 7, title: "Final Touch-Up & Sparkling Clean", trade: "Cleaning Crew", deps: ["MS-68"], insp: false, col: 40, row: 1 },
  { id: "MS-70", num: 70, stage: 7, title: "Closing, Key Handover & Warranty Binder", trade: "BIDDISON Homes", deps: ["MS-69"], insp: false, col: 41, row: 1 }
];

const MS_MAP = {};
SCHEDULE_MILESTONES.forEach(m => { MS_MAP[m.id] = m; });