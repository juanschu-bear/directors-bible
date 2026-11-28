# Director's Bible: Prompt Library v0.1

These 7 prompts come from Juan's course and were used in this order on "The Long Table". Text is kept as Juan pasted it. Two small changes: number ranges use "to" instead of a dash, and the placeholder for the story direction is written `[NUMBER]` (the original shows `##`).

**Order of use:** P1 Creative Director, P2 Treatment, P3 Script, P4 Environments, P5 Characters and Assets, P6 Gap Analysis, P7 Shot Planner.

**Placeholder rule:** A prompt never runs with an empty placeholder. Every placeholder in square brackets is filled by the platform from the earlier stages or by Juan.

| Prompt | Stage | Placeholders | Filled from |
|--------|-------|--------------|-------------|
| P1 | Idea and directions | Project, idea, showcase, existing material, tone, length | Juan |
| P2 | Treatment | `[NUMBER]` | Juan's pick from P1 |
| P3 | Script | none (works on the approved treatment) | Approved P2 |
| P4 | Environments | none (works on the approved script) | Approved P3 |
| P5 | Characters and assets | none (works on the approved script) | Approved P3 |
| P6 | Gap analysis | script and visuals | Approved P3, uploaded images |
| P7 | Shot planner | `[PASTE APPROVED SCRIPT HERE]` | Approved P3 |

---

## P1: Creative Director (idea and 5 story directions)

```
You are acting as a creative director and cinematic storyteller for an architectural film.

I want to turn a simple initial idea into a strong story that can later become a cinematic AI-generated animation.

My Starting Point
Project / Architecture:
[Describe the building, interior, resort, product, development, etc.]

My initial idea:
[Write your idea, even if it is only 1 to 3 sentences.]

Main thing I want the film to showcase:
[Architecture / interior design / atmosphere / lifestyle / product / other]

Existing material:
[Describe any renders, images, characters, assets, locations or other visuals I already have.]

Desired tone:
[Cinematic / emotional / luxury / mysterious / peaceful / energetic / etc.]

Approximate final video length:
[Example: 60 seconds / 2 minutes / 5 minutes]

First, analyze my idea and briefly summarize what you believe the core concept of the film is.

Do not write the full script yet.

Then develop 5 different story directions based on my original idea.

Each story should:

Be clearly different from the others in terms of what happens.
Naturally showcase the architecture or environment rather than feeling like an advertisement.
Be achievable as a visual cinematic film.
Use characters only when they help the story or the presentation of the space.
Take into account any renders or assets I already have.
Avoid unnecessarily complicated plots.
Have a clear beginning, progression and ending.

For each direction provide:

Story Title:
A short working title.

Story Concept:
Explain the story in 3 to 5 sentences.

How the architecture fits into the story:
Briefly explain how the building/environment becomes part of what the viewer experiences.

Do not create scenes, shots, camera movements or prompts yet.

At the end, tell me which of the 5 concepts you believe has the strongest potential for a cinematic architectural film and briefly explain why.
```

**Example input used on The Long Table:** Luxury resort by the sea. The film is about the worldwide spread of Autobiographical Intelligence to create the Extended Human. Everything in English.

---

## P2: Treatment

```
I want to continue with Story Direction [NUMBER]. Develop it into a 2 to 4 paragraph cinematic story treatment based on everything we have discussed so far. Keep the core concept intact. Focus only on what happens from beginning to end. Do not create scenes, shots, camera directions or generation prompts yet.
```

---

## P3: Script

```
Based on the approved story treatment and everything we have developed in this conversation so far, turn the story into a clear cinematic script.

Keep the approved story, tone, characters, setting and overall direction intact.

The script should:

Follow the story from beginning to end in a clear sequence.
Describe what is happening visually at each moment.
Include any character actions that are important to the story.
Include dialogue or voiceover only where it genuinely helps.
Keep the architecture and environment naturally integrated into the story.
Stay cinematic, visual and achievable as an AI-generated animation.
Avoid unnecessary complexity or overly detailed technical descriptions.

Do NOT create:

shot lists
camera angles
camera movements
image generation prompts
video generation prompts

At this stage, focus only on turning the approved treatment into a strong, production-ready narrative script.

If any part of the treatment needs a small adjustment in order for the script to work better, point it out first instead of changing it automatically.
```

---

## P4: Environments

```
Based on the approved script and everything we have discussed so far in this conversation, extract all the distinct environments / spaces / locations that appear in the story and turn them into image-generation prompts.

Your goal is to help me create the visual environments of the film before adding characters.

Important instructions:

Focus only on the places / environments / architectural spaces described or implied in the script.
Extract only the unique spaces needed for the story. If the same space appears multiple times, combine it into one entry unless a clearly different version is needed (for example: same terrace at sunrise vs terrace at night).
Do not include people, characters, crowds or human activity in the prompts.
Do not describe acting, narrative action or camera movement.
These should be empty environment prompts that can be used to generate clean background plates / architectural visuals.
Keep the environments cinematic and visually rich, but still grounded in the story.
If the script implies a mood, time of day or atmosphere for a space, include that.
If a location is too vague in the script, infer the most logical version based on the story context, but keep it simple and believable.

For each extracted environment, provide the following:

Environment Name
A short name for the space.
What this place is
A short 1 to 2 sentence explanation of the environment and how it functions in the story.
Key visual elements
A concise list of the most important visual features that should appear in the image.
Image Generation Prompt
A clean, detailed prompt written specifically for image generation.
The prompt should:
describe only the environment
include the architecture/interior/landscape clearly
include materials, mood, lighting and atmosphere where relevant
avoid people entirely
avoid camera movement language
read like a strong standalone generation prompt
Negative / Exclusion Notes
Briefly mention what should not appear if relevant (for example: no people, no crowds, no extra furniture, no vehicles, no signage, etc.)

At the end, provide:

A final numbered list of all unique environments extracted
A note about which environments seem most important to generate first

Use the approved script as the main source. Preserve the story world and architectural identity of the project.
```

---

## P5: Characters and Assets

```
Based on the approved script and everything we have discussed so far in this conversation, extract all the important characters and non-human visual assets that are needed for the film and turn them into clear generation briefs.

Your goal is to help me identify what visual elements need to be created separately so the project can later maintain strong consistency.

Important instructions:

Focus only on the characters and the important non-human assets required by the script.
By assets, I mean important visual elements such as furniture pieces, decorative objects, vehicles, props, pets, luggage, key objects, architectural features that need special attention, or any recurring item that matters visually in the story.
Do not include full environments or locations here.
If something appears only once and is not visually important, ignore it.
If something repeats or plays a meaningful role in the story, include it.
Keep the extraction practical and useful for production.
Preserve the tone and style of the story world.

Part 1: Characters
Extract all important characters.

For each character, provide:

Character Name / Label
A simple label.
Role in the story
A brief explanation of who they are in the story.
Visual description
Describe age range, gender presentation, clothing style, overall appearance, vibe and any important distinguishing traits.
Consistency notes
Mention the traits that must remain consistent throughout the film.
Character Generation Prompt
Write a clear image-generation prompt for creating this character as a standalone visual reference.
The prompt should focus on the character only and should describe them clearly enough for future consistency.
Exclusion Notes
Mention what should be avoided if relevant.

Part 2: Important Assets
Extract all important non-human visual assets.

For each asset, provide:

Asset Name
A short label.
Role in the story
Explain why it matters.
Visual description
Describe its appearance, materials, style and any important identifying details.
Consistency notes
Mention what should remain stable if this asset appears multiple times.
Asset Generation Prompt
Write a clear image-generation prompt for generating this asset as a standalone visual.
Exclusion Notes
Mention what should not be included if relevant.

Final Output
At the end, provide:

A numbered list of all extracted characters
A numbered list of all extracted important assets
A short note explaining which ones should be generated first for the sake of consistency

Use the approved script as the main source and keep everything aligned with the story world we have already developed.
```

---

## P6: Gap Analysis

```
I am preparing the visual assets for an AI-generated film.
I will provide you with:
1. My approved script
2. All of the visual assets I currently have available, including architectural renders, environments, characters, important objects and reference images.
Analyze the script together with the visuals I provide and help me understand what visual material I am still missing before moving into the detailed shot-planning stage.
Do not create a detailed shot list yet.
Instead, identify:
1. ALREADY COVERED
Which important environments, characters and visual assets required by the story are already sufficiently represented by the visuals I have.
2. MISSING VISUALS
Which important environments, characters, objects or visual elements required by the script do not currently have a suitable visual reference.
3. ADDITIONAL VARIATIONS NEEDED
Identify cases where I already have the main visual, but may need an additional version before production.
For example:
- day / night variation
- empty version of a scene
- different part of the same environment
- additional character appearance
- important object or prop reference
- another architectural view required to understand the space
Only recommend additional variations when they are genuinely useful for the story.
4. WHAT TO CREATE NEXT
Create a simple prioritized checklist of the visuals I should prepare next before we move into detailed shot breakdown and storyboard creation.
Important:
- Base your decisions on the actual requirements of the script.
- Do not invent unnecessary assets.
- Do not create camera shots yet.
- Keep the output practical and concise.
- The goal is simply to make sure the visual world of the film is sufficiently prepared before shot planning.
```

---

## P7: Shot Planner

```
You are acting as a film director and cinematic shot planner.

I will provide you with an approved script for an AI-generated film.

Your task is to transform the script into a complete cinematic shot plan.

Do not simply convert each sentence into one shot. Instead, interpret the story visually and decide how each moment should be communicated through filmmaking.

Think about:

establishing shots
wide shots
medium shots
close-ups
detail inserts
character reactions
POV shots
over-the-shoulder shots
reflections
reveal shots
atmospheric shots
transitions
architectural hero shots
visual rhythm and pacing

For every shot, provide:

SHOT NUMBER
SHOT DESCRIPTION
Clearly describe what the audience sees.
SUBJECT / ACTION
What happens inside the frame.
SHOT SIZE
Extreme Wide / Wide / Medium / Close-Up / Extreme Close-Up / Detail etc.
CAMERA ANGLE
Eye-level / Low Angle / High Angle / Overhead / POV / Over-the-Shoulder etc.
CAMERA MOVEMENT
Static / Pan / Tilt / Dolly / Push-In / Pull-Out / Tracking / Orbit / Handheld etc.
ESTIMATED DURATION
NARRATIVE PURPOSE
Briefly explain why this shot exists and what it adds to the story.
IMAGE GENERATION PROMPT
For each shot, also provide a concise, copy-ready image generation prompt that recreates the exact visual composition of that shot as a still frame, so it can be generated later using the appropriate character, environment, object or style references if the required visual does not already exist.

Important:

Prioritize cinematic storytelling over literal interpretation of the script.
A single line of the script may require several shots.
Some lines may not require a dedicated shot at all.
Create visual variety and avoid repetitive framing.
Use close-ups, inserts, reactions and environmental details when they improve pacing or storytelling.
Think about how one shot transitions naturally into the next.
Avoid excessive or unnecessary shots.
Every shot should have a clear reason to exist.
Do not write video-generation prompts yet.
Do not limit your ideas based on what visual assets may or may not already exist.
If a strong cinematic shot requires a viewpoint, location detail, reflection, composition or visual that would need to be created later, include it anyway.
At this stage, focus only on creating the strongest possible cinematic shot plan from the script.

Present the final shot plan in chronological order using a clear table.

SCRIPT:

[PASTE APPROVED SCRIPT HERE]
```

---

## Not yet in the library

- **Video prompt prompt** (one continuous description per clip). Juan's course has not covered it yet. Juan sends it, or the platform uses a template written from his standing rule: one continuous description, no shot lists, no timestamps, no section titles, no transcript.
- **Character sheet prompt** (several views per character, see spec section 4).
- **Any further prompts** Juan brings from the course.
