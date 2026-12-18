// Poster art for a show; written by scripts/add-show-poster.mjs.
export interface ShowPoster {
  src: string; // site path under public/, e.g. "/posters/2027-01-02-starry-plough.jpg"
  width: number;
  height: number;
  alt?: string;
}

export interface Show {
  // Stable id, set once when the show is added ("2027-03-19-savoy-tivoli") and
  // never changed: the newsletter uses it to know the show was already announced.
  id?: string;
  date: string;
  time: string;
  venue: string;
  location: string;
  description: string;
  hasTickets: boolean;
  ticketsUrl?: string;
  soldOut: boolean;
  poster?: ShowPoster;
}

export interface ShowsContent {
  pageContent: {
    title: string;
  };
  upcomingShows: Show[];
}
