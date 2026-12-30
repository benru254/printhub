// "What should I choose?" Short and calm, closed until someone wants it. A beginner gets an
// answer to follow; someone who knows printing never has to read it.
const HELP = {
  size: ['What size should I take?', (p) => (p.id === 'business-cards'
    ? ['85 × 55 mm is the most common card. It fits every wallet and costs least, because more fit on our sheet.', 'Already have a design? Just add your file: we read the size from it.']
    : p.kind === 'area' ? ['Measure the place where it will hang. For a shop front or a stage, 2 × 1 metres can be read from across the road.'] : ['A5 is half of an A4 page, the size most flyers have. A6 is a postcard. A4 is a normal page.', 'Already have a design? Just add your file: we read the size from it.'])],
  quantity: ['How many should I order?', (p) => (p.kind === 'sheet'
    ? ['Ordering more at once makes each one cheaper: the green line shows how much you save.', 'Reprinting later is easy. We keep your design, and you order again in one tap.'] : ['Ordering more at once makes each one cheaper. We keep your design for the next time.'])],
  paper: ['Which paper is right?', () => ['“gsm” is how thick the paper is. 80 is office paper, 130 to 170 is a flyer, 250 to 350 is a card.', 'Not sure? Take the first one: it is what most people choose.']],
  sides: ['One side or both?', () => ['One side is cheaper. Both sides gives room for a map, a price list or your services, and leaves the front clean.', 'When you add a file, we choose it for you from the number of pages.']],
  edge: ['What does this mean?', () => ['Colour to the edge: a photo or a coloured background runs right to the cut. It looks the most professional.', 'White border: a thin strip of white paper stays around the design. If your design is on white paper, both look the same.']],
  laminate: ['Do I need lamination?', () => ['It is a thin plastic film that protects against water, dirt and scratches. Good for cards and menus that are handled a lot.', 'Matt feels soft and has no shine. Glossy makes colours and photos stand out. You cannot write on glossy with a normal pen.', 'For flyers that are given away, you normally do not need it.']],
  design: ['What file do I need?', () => ['Best is a PDF from whoever made your design. A sharp photo or picture also works: choose the front and the back together.', 'A picture saved from WhatsApp is often too small and prints blurry. Ask for the original file, or send it as a document.', 'No design? Choose “Design it for me”. You see it and approve it before we print.']],
};

export default function Help({ about, product }) {
  const h = HELP[about];
  if (!h) return null;
  return (
    <details className="help">
      <summary>ⓘ {h[0]}</summary>
      <div>{h[1](product).map((t) => <p key={t}>{t}</p>)}</div>
    </details>
  );
}
