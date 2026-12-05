// Terrain features as taught in TC 3-25.26, Map Reading and Land Navigation,
// chapter 10 (Elevation and Relief). Text is paraphrased for training feedback.
export const FEATURES = {
  hill: {
    name: 'Hill', group: 'Major',
    def: 'An area of high ground. From a hilltop the ground slopes down in all directions.',
    map: 'Concentric closed contour rings; the smallest ring is the top.',
    view: 'Ground falls away on every side and you see over the surrounding terrain.',
  },
  saddle: {
    name: 'Saddle', group: 'Major',
    def: 'A dip or low point between two areas of higher ground. It is not necessarily the lower ground between two hilltops; it may be a break along a level ridge crest.',
    map: 'An hourglass shape: two sets of closed rings facing each other across the low point.',
    view: 'High ground rises in two opposite directions; the ground falls off in the other two.',
  },
  valley: {
    name: 'Valley', group: 'Major',
    def: 'A stretched-out groove in the land, usually formed by a stream or river, with high ground on three sides and usually a course of running water.',
    map: 'U- or V-shaped contours; the closed end of the U or V points upstream, toward higher ground. A blue stream line usually runs down the centre.',
    view: 'Ground rises on both sides and ahead (upstream); it opens out downstream.',
  },
  ridge: {
    name: 'Ridge', group: 'Major',
    def: 'A sloping line of high ground. Walking along the crest, the ground slopes down on both sides and the crest itself rises or falls gently.',
    map: 'Elongated U- or V-shaped contours; the closed end points away from the high ground. Contours on both flanks run parallel to the crest.',
    view: 'Ground falls away to both sides; the crest line runs off in front of or behind you with little change in height.',
  },
  depression: {
    name: 'Depression', group: 'Major',
    def: 'A low point in the ground or a sinkhole: an area of low ground surrounded by higher ground in all directions.',
    map: 'Closed contours with tick marks (hachures) pointing toward the low ground.',
    view: 'Ground rises around you in every direction; your view is short and closed in.',
  },
  draw: {
    name: 'Draw', group: 'Minor',
    def: 'A less developed stream course than a valley, with essentially no level ground. The ground slopes upward on three sides and downward in the other.',
    map: 'Tight U- or V-shaped contours pointing upstream (toward high ground); often between two spurs.',
    view: 'Close slopes rise on both sides and steeply ahead; the only open direction is downhill.',
  },
  spur: {
    name: 'Spur', group: 'Minor',
    def: 'A short, continuous sloping line of higher ground, normally jutting out from the side of a ridge, often formed by two parallel streams cutting draws down its sides.',
    map: 'U- or V-shaped contours pointing away from the high ground, shorter than a ridge.',
    view: 'Ground falls away to both sides and to the front; behind you it climbs to the parent ridge or hill.',
  },
  cliff: {
    name: 'Cliff', group: 'Minor',
    def: 'A vertical or near-vertical slope.',
    map: 'Contours converge into one carrying line or are very close together, often with tick marks pointing toward low ground.',
    view: 'An abrupt wall or drop-off.',
  },
  cut: {
    name: 'Cut', group: 'Supplementary',
    def: 'A man-made feature made by cutting through raised ground, usually to form a level bed for a road or railroad.',
    map: 'A contour line along the cut with tick marks extending from the cut line to the roadbed (shown when 10 feet or more).',
    view: 'Banks rise on both sides of the road or track.',
  },
  fill: {
    name: 'Fill', group: 'Supplementary',
    def: 'A man-made feature made by filling a low area, usually to form a level bed for a road or railroad.',
    map: 'A contour line along the fill with tick marks pointing toward lower ground (shown when 10 feet or more).',
    view: 'The road or track sits up on an embankment with ground dropping away on both sides.',
  },
};
