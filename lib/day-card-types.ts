export const EMPTY_STAY_MESSAGE =
  "We do not have any available stay for your selected date. Please change the neighborhood or date to find a suitable stay." as const;

export interface StayCard {
  listing_type: "stay";
  listing_id: string;
  category: "apartment" | "guesthouse" | "hotel" | "machiya" | "ryokan";
  name: string;
  short_description: string;
  price: number;
  price_basis: "per_night";
}

export interface ExperienceCard {
  listing_type: "experience";
  listing_id: string;
  category:
    | "cooking_class"
    | "craft_workshop"
    | "food_tour"
    | "garden"
    | "kimono"
    | "tea_ceremony"
    | "temple_and_shrine"
    | "walking_tour";
  name: string;
  short_description: string;
  price: number;
  price_basis: "per_person";
  max_guests: number;
  duration_hours: number;
  start_time: string;
  review_count: number;
  rating: number | null;
}

export interface FilledDayCard {
  status: "filled";
  date: string;
  trip_start: string;
  trip_end: string;
  neighborhood: string;
  stay: StayCard;
  experiences: ExperienceCard[];
}

export interface EmptyDayCard {
  status: "empty";
  date: string;
  trip_start: string;
  trip_end: string;
  neighborhood: string;
  message: typeof EMPTY_STAY_MESSAGE;
  stay: null;
  experiences: ExperienceCard[];
}

export type DayCard = FilledDayCard | EmptyDayCard;
