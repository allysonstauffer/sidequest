import { HOBBIES, SKILL_LEVELS, toSelection } from "./model.ts";
import suppliedActivityIdeas from "./curatedActivityIdeas.json" with { type: "json" };
import type { Hobby } from "./hobbyCatalogue.ts";
import type { Preference, SkillLevel } from "./model.ts";

export interface Activity {
  id: string;
  title: string;
  description: string;
  hobby: string;
  difficulty: SkillLevel;
}

const CURATED_ACTIVITIES: readonly Activity[] = [
  {
    id: "photography-composition",
    title: "Explore photo composition",
    description:
      "Photograph the same subject three ways: centered, off-center, and framed by its surroundings. Compare your favorites.",
    hobby: "photography",
    difficulty: "Beginner"
  },
  {
    id: "photography-motion",
    title: "Capture motion in two ways",
    description:
      "Use a fast shutter speed to freeze movement, then a slow shutter speed to show motion. Compare the results.",
    hobby: "photography",
    difficulty: "Intermediate"
  },
  {
    id: "photography-lighting",
    title: "Shape a portrait with light",
    description:
      "Create three portraits using the same light source at different angles. Study how the shadows change the mood.",
    hobby: "photography",
    difficulty: "Advanced"
  },
  {
    id: "photography-editorial",
    title: "Create a cohesive photo essay",
    description:
      "Plan, shoot, and edit a five-image story with consistent lighting and color. Give each image a distinct role in the sequence.",
    hobby: "photography",
    difficulty: "Expert"
  },
  {
    id: "photography-color-study",
    title: "Make a color study",
    description:
      "Photograph one color in different places and lighting. Arrange your favorite images into a small visual study.",
    hobby: "photography",
    difficulty: "Beginner"
  },
  {
    id: "gardening-herbs",
    title: "Start a small herb garden",
    description:
      "Choose an herb suited to your space, plant it in a draining container, and record its light and watering needs.",
    hobby: "gardening",
    difficulty: "Beginner"
  },
  {
    id: "gardening-seasonal-plan",
    title: "Plan a seasonal garden",
    description:
      "Map your available space and sunlight, then choose compatible plants and sketch a planting calendar for your local season.",
    hobby: "gardening",
    difficulty: "Intermediate"
  },
  {
    id: "gardening-propagation",
    title: "Compare propagation methods",
    description:
      "Try two appropriate propagation methods for a plant you know. Track rooting time and growth under the same conditions.",
    hobby: "gardening",
    difficulty: "Advanced"
  },
  {
    id: "gardening-trial",
    title: "Design a small growing trial",
    description:
      "Compare two growing conditions with repeated plantings. Keep other variables consistent and use your observations to plan the next season.",
    hobby: "gardening",
    difficulty: "Expert"
  },
  {
    id: "gardening-pollinator-planter",
    title: "Create a pollinator-friendly planter",
    description:
      "Choose a mix of flowering plants suited to your space, then plan a container garden that offers blooms across the season.",
    hobby: "gardening",
    difficulty: "Beginner"
  },
  {
    id: "cooking-salad",
    title: "Build a balanced salad",
    description:
      "Combine something crisp, something creamy, and a simple dressing. Taste and adjust the salt and acidity before serving.",
    hobby: "cooking",
    difficulty: "Beginner"
  },
  {
    id: "cooking-pan-sauce",
    title: "Practice a pan sauce",
    description:
      "Use the browned bits from sautéed mushrooms to make a sauce. Adjust its consistency, seasoning, and acidity.",
    hobby: "cooking",
    difficulty: "Intermediate"
  },
  {
    id: "cooking-fresh-pasta",
    title: "Make filled pasta from scratch",
    description:
      "Prepare dough and a filling, shape a small batch, and test one piece before cooking the rest. Note what improves the texture.",
    hobby: "cooking",
    difficulty: "Advanced"
  },
  {
    id: "cooking-tasting-menu",
    title: "Develop a seasonal tasting menu",
    description:
      "Design three courses with complementary textures and flavors. Create a preparation schedule and refine the plating through a trial run.",
    hobby: "cooking",
    difficulty: "Expert"
  },
  {
    id: "cooking-seasonal-soup",
    title: "Make a seasonal soup",
    description:
      "Choose a few seasonal ingredients, build a flavorful base, and adjust the texture and seasoning until the ingredients come together.",
    hobby: "cooking",
    difficulty: "Beginner"
  },
  {
    id: "baking-cookie-decor",
    title: "Decorate a batch of cookies",
    description:
      "Bake a small batch of cookies and try two simple decorating styles. Compare how color and pattern change the finished look.",
    hobby: "baking",
    difficulty: "Beginner"
  },
  {
    id: "baking-recipe-variation",
    title: "Try a recipe variation",
    description:
      "Choose a familiar baked good and change one flavor or texture element. Keep notes so you can compare the result with the original.",
    hobby: "baking",
    difficulty: "Intermediate"
  },
  {
    id: "board-games-new-mechanic",
    title: "Prototype a tabletop game mechanic",
    description:
      "Invent one simple player action, write a few clear rules, and test the mechanic with paper pieces before building anything elaborate.",
    hobby: "board-tabletop-games",
    difficulty: "Beginner"
  },
  {
    id: "board-games-cooperative-challenge",
    title: "Create a cooperative game challenge",
    description:
      "Design a short scenario where players work toward one shared goal. Playtest it and adjust the rules to keep everyone involved.",
    hobby: "board-tabletop-games",
    difficulty: "Intermediate"
  },
  {
    id: "blogging-cafe-review-series",
    title: "Write a three-post neighborhood cafe review series",
    description:
      "Choose three local cafes and use the same outline for each post: what to order, what the space is like, and who might enjoy it. Take your own photos, then use the third post to compare the spots and help readers choose one.",
    hobby: "blogging",
    difficulty: "Beginner"
  },
  {
    id: "crochet-first-coaster",
    title: "Crochet a simple coaster",
    description:
      "Practice a consistent stitch pattern while making a small coaster. Try a second one and compare the edges and tension.",
    hobby: "crocheting",
    difficulty: "Beginner"
  },
  {
    id: "crochet-granny-square",
    title: "Make a colorful granny square",
    description:
      "Choose two or three colors and crochet a granny square. Plan how several squares could fit together into a larger project.",
    hobby: "crocheting",
    difficulty: "Intermediate"
  },
  {
    id: "dance-short-combination",
    title: "Learn a short dance combination",
    description:
      "Pick a short sequence in a style you enjoy, practice it in small sections, and record a final take to notice your progress.",
    hobby: "dance",
    difficulty: "Beginner"
  },
  {
    id: "dance-create-phrase",
    title: "Create your own movement phrase",
    description:
      "Choose a piece of music and build a short sequence using a repeated movement, a pause, and a change of direction.",
    hobby: "dance",
    difficulty: "Intermediate"
  },
  {
    id: "drawing-everyday-object",
    title: "Sketch an everyday object",
    description:
      "Draw one familiar object from three angles. Focus on its basic shapes before adding small details.",
    hobby: "drawing",
    difficulty: "Beginner"
  },
  {
    id: "drawing-negative-space",
    title: "Draw a still life with negative space",
    description:
      "Arrange a few objects and sketch the shapes between them first. Use those spaces to check the proportions of your drawing.",
    hobby: "drawing",
    difficulty: "Intermediate"
  },
  {
    id: "journaling-week-of-noticing",
    title: "Keep a week of noticing",
    description:
      "Write down one small detail you notice each day. At the end of the week, look for a pattern or theme in your entries.",
    hobby: "journaling",
    difficulty: "Beginner"
  },
  {
    id: "journaling-illustrated-theme",
    title: "Build an illustrated theme journal",
    description:
      "Choose a theme for a short journal series and combine brief notes with sketches, ticket stubs, or other paper keepsakes.",
    hobby: "journaling",
    difficulty: "Intermediate"
  },
  {
    id: "knitting-stitch-sampler",
    title: "Knit a small stitch sampler",
    description:
      "Practice a few basic knit and purl patterns in one small swatch. Label each section so you can use it as a reference later.",
    hobby: "knitting",
    difficulty: "Beginner"
  },
  {
    id: "knitting-striped-accessory",
    title: "Plan a striped knitting project",
    description:
      "Choose a small accessory, sketch a stripe sequence, and knit a sample to see how the colors and stitch pattern work together.",
    hobby: "knitting",
    difficulty: "Intermediate"
  },
  {
    id: "origami-paper-collection",
    title: "Fold a collection of paper shapes",
    description:
      "Choose three beginner origami models and fold them from the same paper size. Arrange the finished pieces as a small display.",
    hobby: "origami",
    difficulty: "Beginner"
  },
  {
    id: "origami-modular-sculpture",
    title: "Build a modular origami sculpture",
    description:
      "Fold several matching units and connect them into a small geometric sculpture. Adjust the number of units to change its shape.",
    hobby: "origami",
    difficulty: "Intermediate"
  },
  {
    id: "painting-limited-palette",
    title: "Paint a still life with three colors",
    description:
      "Set up a simple still life and limit your palette to three colors. Mix variations to suggest light, shadow, and depth.",
    hobby: "painting",
    difficulty: "Beginner"
  },
  {
    id: "painting-mini-series",
    title: "Create a three-piece painting series",
    description:
      "Paint the same subject at three different times or moods. Use a consistent palette to tie the small series together.",
    hobby: "painting",
    difficulty: "Intermediate"
  },
  {
    id: "pottery-pinch-pot",
    title: "Make a small pinch pot",
    description:
      "Shape a small pinch pot and experiment with a simple rim or surface texture. Follow the clay and studio instructions for drying and firing.",
    hobby: "pottery",
    difficulty: "Beginner"
  },
  {
    id: "pottery-matching-cups",
    title: "Create a pair of matching clay cups",
    description:
      "Make two small cups using the same shaping approach. Compare their profiles and refine the second one based on the first.",
    hobby: "pottery",
    difficulty: "Intermediate"
  },
  {
    id: "reading-book-journal",
    title: "Start a book journal",
    description:
      "After each reading session, note one memorable passage, one question, and a quick reaction. Review the entries when you finish the book.",
    hobby: "reading",
    difficulty: "Beginner"
  },
  {
    id: "reading-theme-pair",
    title: "Compare two books around a theme",
    description:
      "Choose two books connected by a theme and track how each one approaches it. Write a short comparison of what stood out to you.",
    hobby: "reading",
    difficulty: "Intermediate"
  },
  {
    id: "sewing-reusable-tote",
    title: "Sew a simple reusable tote",
    description:
      "Choose sturdy fabric and sew a basic tote. Add one pocket or a contrasting detail to make the design your own.",
    hobby: "sewing",
    difficulty: "Beginner"
  },
  {
    id: "sewing-visible-mending",
    title: "Try visible mending",
    description:
      "Repair a small worn area with a contrasting thread or fabric patch. Treat the repair as a decorative feature of the garment.",
    hobby: "sewing",
    difficulty: "Intermediate"
  },
  {
    id: "woodworking-desk-organizer",
    title: "Build a small desk organizer",
    description:
      "Sketch a simple organizer for a few desk items, measure the space, and assemble a small project using suitable prepared materials.",
    hobby: "woodworking",
    difficulty: "Beginner"
  },
  {
    id: "woodworking-joint-sampler",
    title: "Make a woodworking joint sampler",
    description:
      "Practice a few basic joinery approaches on offcuts and record which ones suit different small project ideas.",
    hobby: "woodworking",
    difficulty: "Intermediate"
  },
  {
    id: "writing-microfiction",
    title: "Write a piece of microfiction",
    description:
      "Write a complete story in a few paragraphs. Give the main character a clear choice and end with a detail that changes how the story reads.",
    hobby: "writing",
    difficulty: "Beginner"
  },
  {
    id: "writing-character-voice",
    title: "Explore a character's voice",
    description:
      "Write the same short scene from two characters' perspectives. Use their word choices and observations to make each voice distinct.",
    hobby: "writing",
    difficulty: "Intermediate"
  },
  {
    id: "yoga-gentle-flow",
    title: "Create a gentle yoga flow",
    description:
      "Put together a short sequence of familiar, comfortable poses with an easy transition between each. Adapt the movements to your own needs.",
    hobby: "yoga",
    difficulty: "Beginner"
  },
  {
    id: "yoga-breathing-sequence",
    title: "Plan a breath-led yoga sequence",
    description:
      "Build a short sequence around steady breathing and unhurried transitions. Keep the movements comfortable and note what helps you focus.",
    hobby: "yoga",
    difficulty: "Intermediate"
  },
  {
    id: "cycling-neighborhood-route",
    title: "Map a neighborhood cycling route",
    description:
      "Plan a familiar, comfortable loop with a few points of interest. Note the distance and what you would change for a future ride.",
    hobby: "cycling",
    difficulty: "Beginner"
  },
  {
    id: "cycling-route-photo-journal",
    title: "Make a cycling route photo journal",
    description:
      "Choose a route you already enjoy and collect a few photos of interesting details along the way. Arrange them into a short visual journal.",
    hobby: "cycling",
    difficulty: "Intermediate"
  },
  {
    id: "hiking-trail-field-guide",
    title: "Create a local trail field guide",
    description:
      "On a familiar trail, note the scenery, plants, and landmarks you notice. Turn your notes into a simple guide for a future visit.",
    hobby: "hiking",
    difficulty: "Beginner"
  },
  {
    id: "hiking-seasonal-observations",
    title: "Compare a trail across seasons",
    description:
      "Record a few observations on a trail you know, then revisit in another season and compare how the landscape has changed.",
    hobby: "hiking",
    difficulty: "Intermediate"
  }
];

const curatedHobbies = new Set([
  ...CURATED_ACTIVITIES.map(({ hobby }) => hobby),
  ...suppliedActivityIdeas.map(({ hobby }) => hobby)
]);

const SUPPLIED_ACTIVITIES: readonly Activity[] =
  suppliedActivityIdeas.map((activity): Activity => ({
    ...activity,
    difficulty: "Beginner"
  }));

function createStarterActivity(hobby: Hobby): Activity {
  const hobbyName = hobby.label.toLocaleLowerCase();
  const focus = hobby.keywords[0] ?? hobbyName;
  return {
    id: `${hobby.id}-quick-start-guide`,
    title: `Create a quick-start guide to ${hobby.label}`,
    description: `Make a one-page guide for beginners in ${hobbyName}, focused on ${focus}. List the basic tools or materials, show the steps for one small first result, and include a photo or sketch of what they will make.`,
    hobby: hobby.id,
    difficulty: "Beginner"
  };
}

export const DEFAULT_ACTIVITIES: readonly Activity[] = [
  ...CURATED_ACTIVITIES,
  ...SUPPLIED_ACTIVITIES,
  ...HOBBIES.filter(({ id }) => !curatedHobbies.has(id)).map(
    createStarterActivity
  )
];

export function recommendActivities(
  activities: readonly Activity[],
  preferences: readonly Preference[]
): Activity[] {
  const selection = toSelection([...preferences]);

  return activities
    .flatMap((activity, index) => {
      const userLevel = selection[activity.hobby];

      if (!userLevel) return [];

      const userRank = SKILL_LEVELS.indexOf(userLevel);
      const difficultyRank = SKILL_LEVELS.indexOf(
        activity.difficulty
      );

      if (
        userRank < 0 ||
        difficultyRank < 0 ||
        difficultyRank > userRank
      ) {
        return [];
      }

      return [
        {
          activity,
          gap: userRank - difficultyRank,
          index
        }
      ];
    })
    .sort((a, b) => a.gap - b.gap || a.index - b.index)
    .map(({ activity }) => activity);
}

export function isActivity(value: unknown): value is Activity {
  if (typeof value !== "object" || value === null) return false;

  const activity = value as Record<string, unknown>;
  return (
    typeof activity.id === "string" &&
    typeof activity.title === "string" &&
    typeof activity.description === "string" &&
    typeof activity.hobby === "string" &&
    SKILL_LEVELS.some((level) => level === activity.difficulty)
  );
}
