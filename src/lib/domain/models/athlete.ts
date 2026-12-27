import { Equipment, EquipmentInventory } from "./equipment";
import { Impediment } from "./impediment";

export enum Sex {
  Male = "male",
  Female = "female",
}

/** Self-reported lifting background, used to estimate loads before any are logged. */
export enum TrainingExperience {
  /** New to lifting, or back after a long break */
  New = "new",
  /** Lifts regularly, under about two years */
  Some = "some",
  /** Two or more years of consistent lifting */
  Experienced = "experienced",
}

/**
 * An athlete's profile containing their preferences,
 * available equipment, and active impediments.
 */
export interface Athlete {
  id: string;
  name: string;
  sex: Sex;
  /** Available equipment */
  equipment: EquipmentInventory;
  /** Active physical impediments / constraints */
  impediments: Impediment[];
  /** Preferred workout duration in minutes */
  preferredDuration?: number;
  /** Fitness framework preference */
  framework?: string;
  /** Notes */
  notes?: string;
  /** Bodyweight in pounds, if the athlete shared it */
  bodyweight?: number;
  /** Lifting background, if the athlete shared it */
  experience?: TrainingExperience;
  /** Weekly Zone 2 minutes to aim for; a default applies when unset */
  zone2Target?: number;
  /** Movement IDs the athlete opted out of; Personalisation never assigns these. */
  optedOutMovements?: ReadonlySet<string>;
}

/**
 * Create a new athlete with sensible defaults.
 */
export function createAthlete(
  id: string,
  name: string,
  sex: Sex,
  equipment: Equipment[] = []
): Athlete {
  return {
    id,
    name,
    sex,
    equipment: new Set(equipment),
    impediments: [],
  };
}
