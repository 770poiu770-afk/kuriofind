// Original editorial guides (Kuriofind). Explainers only: no product rankings, no claims of hands-on testing,
// no affiliate links inside guides. Facts are general, well-established technical knowledge.
export const GUIDES = [
  {
    slug: 'gan-chargers-explained', category: 'gadgets', date: '2026-11-30', minutes: 4,
    title: 'GaN chargers, explained: why phone and laptop chargers got so small',
    summary: 'Gallium nitride lets chargers switch power more efficiently. Here is what that means for size, heat and choosing the right wattage.',
    body: `
<p>If a recent laptop charger looked surprisingly small, there is a good chance it uses <strong>gallium nitride (GaN)</strong> instead of traditional silicon in its power-switching parts.</p>
<h2>What GaN changes</h2>
<p>A charger converts wall power into the lower DC voltage a device needs, switching current on and off very quickly. GaN transistors can switch faster and with lower losses than comparable silicon parts. Less energy lost as heat, and higher switching frequency, allow smaller transformers and components — so the same wattage fits into a smaller case.</p>
<h2>Wattage matters more than the material</h2>
<ul>
<li><strong>Check what your device can accept.</strong> A phone that charges at up to 25 W will not charge faster from a 100 W charger; the device negotiates what it needs.</li>
<li><strong>USB Power Delivery (USB-PD)</strong> is the common USB-C standard that lets the charger and device agree on voltage and current. Laptops typically need a USB-PD charger with enough watts for their spec.</li>
<li><strong>Multi-port chargers share their total.</strong> A "65 W" charger with three ports usually splits that power when several devices are connected; the per-port figures are usually printed on the charger or in its manual.</li>
</ul>
<h2>Quick checklist</h2>
<ol><li>Find your laptop's or phone's maximum charging wattage (manual or spec page).</li><li>Choose a charger whose single-port output covers your largest device.</li><li>Use a cable rated for the current (USB-C cables are commonly rated 60 W or 100 W+).</li><li>Look for recognised safety certifications for your region.</li></ol>`,
  },
  {
    slug: 'power-bank-capacity-mah-vs-wh', category: 'travel', date: '2026-11-30', minutes: 5,
    title: 'Power bank capacity: mAh vs Wh, real-world charges, and flying with batteries',
    summary: 'Why a 10,000 mAh power bank does not give you 10,000 mAh of phone charge, and how the airline watt-hour rules work.',
    body: `
<p>Power banks are sold by <strong>milliamp-hours (mAh)</strong>, but that number is measured at the internal battery-cell voltage, not at the 5 V (or higher) your phone receives over USB.</p>
<h2>Convert mAh to watt-hours</h2>
<p><strong>Wh = mAh × cell voltage ÷ 1000.</strong> Most lithium cells are rated around 3.6–3.7 V, so a 10,000 mAh pack holds roughly 36–37 Wh. Watt-hours let you compare batteries fairly and are what airlines use.</p>
<h2>Why you get fewer charges than expected</h2>
<p>Converting the cell voltage up to USB voltage, plus heat and cable losses, means a noticeable part of the stored energy never reaches your phone. Your phone's own battery is also rated at cell voltage. So divide carefully, and treat "number of charges" claims as optimistic estimates.</p>
<h2>Flying with power banks</h2>
<ul>
<li>Spare lithium batteries, including power banks, generally must travel in <strong>carry-on</strong> baggage, not checked bags.</li>
<li>Under widely used aviation rules, batteries up to <strong>100 Wh</strong> are generally allowed; <strong>100–160 Wh</strong> usually needs airline approval; above 160 Wh is generally not allowed for passengers.</li>
<li>Airlines can be stricter (some restrict using power banks during flight). Always check your airline's current policy before you fly.</li>
</ul>`,
  },
  {
    slug: 'smart-plugs-wifi-zigbee-matter', category: 'smart_home', date: '2026-11-30', minutes: 4,
    title: 'Smart plugs explained: Wi-Fi, Zigbee, Thread and Matter',
    summary: 'The connection type decides whether you need a hub, which apps work, and how reliable your automations will be.',
    body: `
<p>A smart plug is a switch you control from your phone, a voice assistant or an automation. The important difference between models is <strong>how they connect</strong>.</p>
<h2>The main options</h2>
<ul>
<li><strong>Wi-Fi plugs</strong> connect straight to your router — no hub needed. Simple for a few devices; many on one network can crowd it.</li>
<li><strong>Zigbee plugs</strong> use a low-power mesh network and need a compatible hub or bridge. Each mains-powered device can extend the mesh.</li>
<li><strong>Thread plugs</strong> also form a mesh and need a Thread border router (often built into recent smart speakers or hubs).</li>
<li><strong>Matter</strong> is an interoperability standard (running over Wi-Fi or Thread) designed so one device can work across major smart-home ecosystems.</li>
</ul>
<h2>Safety and practical checks</h2>
<ol><li>Check the plug's maximum load (amps/watts) against the appliance. High-draw devices such as heaters need a plug rated for them — or none at all; follow the appliance maker's guidance.</li><li>Make sure the plug type fits your country's sockets.</li><li>If you care about energy use, look for models with energy monitoring.</li><li>Prefer local control options if you want automations to keep working when the internet is down.</li></ol>`,
  },
  {
    slug: 'robot-vacuum-navigation', category: 'smart_home', date: '2026-11-30', minutes: 4,
    title: 'Robot vacuum navigation: LiDAR vs camera vs bump-and-go',
    summary: 'Navigation is the biggest practical difference between robot vacuums. Here is how each approach works and what it is good at.',
    body: `
<p>Suction numbers get the headlines, but <strong>navigation</strong> decides whether a robot vacuum cleans methodically or wanders.</p>
<h2>Three common approaches</h2>
<ul>
<li><strong>Bump-and-go / gyroscope:</strong> the robot moves in patterns and changes direction when it touches obstacles. Simple, usually cheaper, less efficient in large or cluttered homes, and typically without a saved map.</li>
<li><strong>LiDAR (laser) mapping:</strong> a spinning laser measures distances to build a map. Works in the dark and enables room-by-room cleaning and no-go zones in the app.</li>
<li><strong>Camera-based (vSLAM) and obstacle recognition:</strong> cameras track features of the room; some models also use cameras or structured light to recognise objects like cables. Performance can depend on lighting.</li>
</ul>
<h2>What to check</h2>
<ol><li>Whether the app supports saved maps, room selection and no-go zones.</li><li>Threshold/rug height the robot can climb (listed in specs).</li><li>Bin size, and whether a self-empty dock is available.</li><li>Ongoing costs: filters, brushes, dust bags.</li></ol>`,
  },
  {
    slug: 'air-fryers-are-small-convection-ovens', category: 'kitchen', date: '2026-11-30', minutes: 3,
    title: 'Air fryers are small convection ovens — here is what that means',
    summary: 'A fan, a heating element and a compact chamber. Understanding that helps you pick a size and get crisp results.',
    body: `
<p>An air fryer does not fry. It is a compact <strong>convection oven</strong>: a heating element plus a powerful fan that circulates hot air around the food, browning the surface with little or no oil.</p>
<h2>Basket vs oven-style</h2>
<ul><li><strong>Basket models</strong> are compact and heat quickly; you shake the basket for even results.</li><li><strong>Oven-style models</strong> have shelves and a door, fit flatter foods, and often double as small ovens.</li><li><strong>Dual-zone models</strong> cook two foods at different settings at the same time.</li></ul>
<h2>Getting good results</h2>
<ol><li>Do not overcrowd — hot air needs space to circulate.</li><li>Shake or flip halfway through.</li><li>A light coat of oil helps browning on many foods.</li><li>Choose capacity by household size; manufacturers list capacity in litres or quarts.</li></ol>`,
  },
  {
    slug: 'how-kuriofind-works', category: 'lifestyle', date: '2026-11-30', minutes: 3,
    title: 'How Kuriofind works — and how we make money',
    summary: 'We find products people are curious about, explain what they do, and earn a commission on some purchases. Here is exactly how.',
    body: `
<p><strong>Kuriofind</strong> is a product-discovery publisher. We look for useful gadgets, smart-home upgrades and everyday products that are getting attention, and explain what they actually do.</p>
<h2>How we find products</h2>
<p>We watch public, documented signals of interest — for example Wikipedia page-view trends and public discussion volume — and combine them with product information published by merchants and affiliate networks. Rising interest is not the same as people buying, and we say so.</p>
<h2>How we make money</h2>
<p>Some links on this site and in our videos are <strong>affiliate links</strong>. If you buy through one, the merchant or affiliate network may pay us a commission. It does not change your price.</p>
<h2>What we promise</h2>
<ul><li>No fake reviews, testimonials or invented specifications.</li><li>We describe products from the merchant's published information and do not claim to have tested a product unless we say so explicitly.</li><li>Our video visuals are AI-assisted and labeled as such on every platform.</li><li>Every promotional post is labeled as an ad / affiliate content.</li></ul>`,
  },
];

export const guideBySlug = s => GUIDES.find(g => g.slug === s);
