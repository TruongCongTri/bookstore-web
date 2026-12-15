/**
 * English titles, by product id: the original title of a book translated from
 * English, or the title its English edition goes by, so the shelf's search
 * finds it either way ("the english patient" as well as "bệnh nhân người
 * anh"). The store's product names rarely carry them. A subtitle in English
 * on the store ("Dear Human, We Stole Your Crayon!") is searched anyway.
 * Books written in Vietnamese have none. Add a line as books come in.
 */
export const ENGLISH_TITLES: Record<number, string> = {
  5921: "When the Body Says No: The Cost of Hidden Stress",
  5933: "Dear Human, We Stole Your Crayon!",
  5901: "The English Patient",
  5878: "Shibu's Tail",
  5772: "Sympathy Tower Tokyo",
  5508: "In the Realm of Hungry Ghosts: Close Encounters with Addiction",
  5498: "The Hell of Mirrors",
  5467: "Song of Solomon",
  5451: "The Last Leaf and Other Stories",
  5387: "Ferda the Ant",
  5351: "Home Stretch",
  5228: "The Seven Husbands of Evelyn Hugo",
  5200: "The Lottery, or The Adventures of James Harris",
  5197: "Today a Woman Went Mad in the Supermarket",
  5147: "The Darkest Dark",
  5066: "Shanghai Foxtrot",
  4877: "Hedonism 101",
  4774: "Monet's Cat",
  4359: "Stoicism 101",
  4369: "This Is Pleasure",
  3974: "The Bluest Eye",
  3969: "We Have Always Lived in the Castle",
  3732: "Shy Willow",
};
