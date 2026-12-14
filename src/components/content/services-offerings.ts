const responsivePhoto = (path: string) => {
  const image = (width: number) =>
    `https://res.cloudinary.com/cjgxjyub/image/upload/f_auto,q_auto,c_limit,w_${width}/${path}`;
  return {
    src: image(960),
    srcSet: `${image(480)} 480w, ${image(960)} 960w, ${image(1440)} 1440w`,
  };
};

export const servicesOfferings = [
  {
    title: "Materiali pregiati",
    description: "Selezione accurata di materiali di qualità, lavorati con cura da artigiani toscani per garantire durata e bellezza.",
    image: responsivePhoto("v1797002038/1000184076_fkkzbn.jpg"),
  },
  {
    title: "Lavorazioni su misura",
    description: "Ogni progetto nasce su misura, valorizzando la personalità di chi lo indossa con dettagli che fanno la differenza.",
    image: responsivePhoto("v1797002004/1000184180_vhfoot.jpg"),
  },
  {
    title: "Unicità oltre le tendenze",
    description: "Creazioni che interpretano la moda con libertà creativa, esaltando carattere e identità invece di inseguire il momento.",
    image: responsivePhoto("v1797002094/1000183920_zqoixo.jpg"),
  },
];