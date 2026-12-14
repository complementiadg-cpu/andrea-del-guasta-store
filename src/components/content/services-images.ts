const imageUrl = (path: string, width: number) =>
  `https://res.cloudinary.com/cjgxjyub/image/upload/f_auto,q_auto,c_limit,w_${width}/${path}`;

const imagePaths = [
  "v1797001544/1000184068_fl2lbk.jpg",
  "v1797001544/1000183914_tu4vrz.jpg",
  "v1797001544/1000183896_jbvadw.jpg",
  "v1797001544/1000183996_grdykk.jpg",
  "v1797001544/1000183946_ctxafv.jpg",
  "v1797001545/1000183974_mcvv5u.jpg",
  "v1797001545/1000184010_hmvhkq.jpg",
  "v1797001545/1000183956_crtdac.jpg",
  "v1797001553/1000183912_iv1c75.jpg",
];

export const servicesImages = imagePaths.map((path, index) => ({
  src: imageUrl(path, 1280),
  srcSet: `${imageUrl(path, 640)} 640w, ${imageUrl(path, 1280)} 1280w, ${imageUrl(path, 1920)} 1920w`,
  alt: `Moda e creazioni sartoriali Andrea Del Guasta — foto ${index + 1}`,
}));
