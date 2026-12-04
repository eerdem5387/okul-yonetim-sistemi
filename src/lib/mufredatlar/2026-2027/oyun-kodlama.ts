/**
 * LEVENT COLLEGE IB PROGRAMME — GAME CODING ANNUAL CURRICULUM (2026–2027)
 * Programme Duration: 40 weeks
 * Kaynak: "GAME CODING MÜFREDAT.docx" (otomatik aktarıldı; metin kaynak belgeyle aynıdır, yalnızca bariz yazım hataları düzeltildi)
 */

import type { MufredatHafta } from "../ingilizce"

export const OYUN_KODLAMA_MUFREDAT_2026_2027: MufredatHafta[] = [
  { ay: "SEPTEMBER 2026", hafta: 1, konu: "Introduction to Game Development", icerik: "Recognizes the game development process, game genres, and the basic features of platformer games.", hedef: "Examine game genres, analyze examples of 2D platformer games, and identify basic game mechanics." },
  { hafta: 2, konu: "Platformer Game Design", icerik: "Understands the basic structure and gameplay logic of a simple platformer game.", hedef: "Explore character, enemy, obstacle, platform, and goal concepts; design a sample game map on paper." },
  { hafta: 3, konu: "Introduction to Pixel Art", icerik: "Learns the pixel art visual style and basic pixel-drawing techniques.", hedef: "Explore pixel art, create a colour palette, and draw simple character and environment sketches." },
  { hafta: 4, konu: "Character and Game Asset Design", icerik: "Learns to design the basic visual assets used in a platformer game.", hedef: "Prepare designs for the player character, ground, platforms, obstacles, and collectible objects." },
  { hafta: 5, konu: "Character and Game Asset Design", icerik: "Learns to design the basic visual assets used in a platformer game.", hedef: "Prepare designs for the player character, ground, platforms, obstacles, and collectible objects." },
  { ay: "OCTOBER 2026", hafta: 6, konu: "Creating a Project", icerik: "Learns to create a project in Godot suitable for the intended platform.", hedef: "Create the game using the emulator and libraries appropriate for the target platform; integrate GitHub version control." },
  { hafta: 7, konu: "Introduction to the Godot Game Engine", icerik: "Learns the Godot interface, basic concepts, and the game engine’s working logic.", hedef: "Introduce the interface and explore Scene and Node concepts." },
  { hafta: 8, konu: "Configuring Project Settings", icerik: "Configures the project to work with different screen resolutions and adjusts filter settings for pixel games.", hedef: "Configure project settings and scale the game to fit different resolutions. Disable filters to prevent pixel art from appearing blurry." },
  { hafta: 9, konu: "Key Bindings", icerik: "Configures key bindings used by the player through project settings.", hedef: "Assign keys to player actions and configure mouse and keyboard controls." },
  { hafta: 10, konu: "Key Bindings", icerik: "Configures key bindings used by the player through project settings.", hedef: "Assign keys to player actions and configure mouse and keyboard controls." },
  { ay: "NOVEMBER 2026", hafta: 11, konu: "TSCN Structure", icerik: "Understands the difference between scenes and nodes in Godot and prepares the nodes to be used in the game.", hedef: "Begin creating the character node and prepare its required child nodes." },
  { hafta: 12, konu: "Using CollisionObject2D", icerik: "Prepares the collision (hitbox) node, an essential component of the game.", hedef: "Use a collision (hitbox) node to prevent the character from passing through walls and enable responses to surrounding objects and attacks." },
  { hafta: 13, konu: "MID-TERM BREAK", icerik: "", hedef: "" },
  { hafta: 14, konu: "Pixel Art and Sprite Usage", icerik: "Learns the logic of pixel-art graphics and the Sprite2D component.", hedef: "Import ready-made pixel-art character graphics and place the main character in the game scene." },
  { hafta: 15, konu: "Introduction to GDScript Programming", icerik: "Recognizes variables, functions, and basic command structures.", hedef: "Prepare simple GDScript examples and explore the code structure for character movement." },
  { ay: "DECEMBER 2026", hafta: 16, konu: "Moving the Character Left and Right", icerik: "Creates character movement using keyboard inputs.", hedef: "Program the character to move right and left and adjust movement speed." },
  { hafta: 17, konu: "Jumping and Gravity", icerik: "Understands the logic of gravity, jumping, and physical movement.", hedef: "Add a jumping feature and adjust gravity and jump height." },
  { hafta: 18, konu: "Collision System", icerik: "Learns the concepts of CollisionShape2D and physical collision.", hedef: "Add collision areas to the character and platforms and enable the character to stand on platforms." },
  { hafta: 19, konu: "Character Animations", icerik: "Learns to create idle, running, and jumping animations.", hedef: "Prepare animations using AnimatedSprite2D and create transitions according to movement." },
  { hafta: 20, konu: "Camera System", icerik: "Learns how the game camera works and follows the character.", hedef: "Add Camera2D, make it follow the player, and keep it within map boundaries." },
  { ay: "JANUARY 2027", hafta: 21, konu: "Pixel Art Map Design", icerik: "Learns to create a 2D game level using TileMapLayer.", hedef: "Create the first game map using ground, walls, platforms, and decorative elements." },
  { hafta: 22, konu: "Platforms and Obstacles", icerik: "Understands the importance of difficulty and obstacle placement in level design.", hedef: "Create a course with platforms at different heights, spikes, and pits." },
  { hafta: 23, konu: "Health and Damage System", icerik: "Creates a health system using variables and conditional statements.", hedef: "Add a health value and reduce it when the character touches hazardous areas." },
  { hafta: 24, konu: "MID-TERM BREAK", icerik: "", hedef: "" },
  { ay: "FEBRUARY 2027", hafta: 25, konu: "MID-TERM BREAK", icerik: "", hedef: "" },
  { hafta: 26, konu: "Respawning and Checkpoints", icerik: "Learns game states such as character death and restarting.", hedef: "Ensure the character restarts when health is depleted and respawns at checkpoints." },
  { hafta: 27, konu: "Attack Mechanics", icerik: "Understands attack and attack-area systems based on player input.", hedef: "Add a sword attack, an attack animation, and an Area2D-based attack area." },
  { hafta: 28, konu: "First Enemy Character", icerik: "Learns to create an enemy character and implement simple movement behaviours.", hedef: "Prepare a pixel-art enemy scene and make the enemy move left and right on a platform." },
  { ay: "MARCH 2027", hafta: 29, konu: "Object Collection System", icerik: "Learns object-collection mechanics using Area2D and signals.", hedef: "Add gold, stars, or keys to the game map and enable the character to collect them." },
  { hafta: 30, konu: "PUBLIC HOLIDAY", icerik: "", hedef: "" },
  { hafta: 31, konu: "NPC Character Creation", icerik: "Learns the concept of NPCs and the structure of characters that interact with the player.", hedef: "Add an NPC and enable dialogue to begin when the player approaches." },
  { hafta: 32, konu: "Dialogue System", icerik: "Learns to create dialogue boxes and display text sequentially.", hedef: "Prepare an NPC dialogue panel and allow dialogue to progress with a key press." },
  { ay: "APRIL 2027", hafta: 33, konu: "Simple Quest System", icerik: "Understands quest initiation, completion, and condition-based game progression.", hedef: "Create an NPC quest to find a key and make the door open when the quest is completed." },
  { hafta: 34, konu: "MID-TERM BREAK", icerik: "", hedef: "" },
  { hafta: 35, konu: "Game Interface (UI)", icerik: "Learns to design in-game indicators", hedef: "Add a health indicator, collectible count, quest information, and interaction prompts." },
  { hafta: 36, konu: "Game Interface (UI)", icerik: "Learns to design in-game indicators and the user interface.", hedef: "Add a health indicator, collectible count, quest information, and interaction prompts." },
  { ay: "MAY 2027", hafta: 37, konu: "Boss Movement and Attacks", icerik: "Learns to use timers and simple enemy behaviours.", hedef: "Program the boss to approach the player and attack at regular intervals." },
  { hafta: 38, konu: "Boss Fight Mechanics", icerik: "Creates a combat system using win and lose conditions.", hedef: "Complete boss damage, boss health bar, and door-opening mechanics when the boss is defeated." },
  { hafta: 39, konu: "Sound Effects and Visual Improvements", icerik: "Understands how sound and visual effects contribute to the gaming experience.", hedef: "Add sound effects for jumping, attacking, taking damage, collecting objects, and boss battles." },
  { hafta: 40, konu: "Main Menu and End-of-Game Screens", icerik: "Learn scene transitions and basic menu systems.", hedef: "Prepare Start, Retry, and Exit options and add victory and defeat screens." },
]
