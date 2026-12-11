import materiali480 from "@/assets/services-offerings/materiali-480.webp.asset.json";
import materiali960 from "@/assets/services-offerings/materiali-960.webp.asset.json";
import materiali1440 from "@/assets/services-offerings/materiali-1440.webp.asset.json";
import lavorazioni480 from "@/assets/services-offerings/lavorazioni-480.webp.asset.json";
import lavorazioni960 from "@/assets/services-offerings/lavorazioni-960.webp.asset.json";
import lavorazioni1440 from "@/assets/services-offerings/lavorazioni-1440.webp.asset.json";
import unicita480 from "@/assets/services-offerings/unicita-480.webp.asset.json";
import unicita960 from "@/assets/services-offerings/unicita-960.webp.asset.json";
import unicita1440 from "@/assets/services-offerings/unicita-1440.webp.asset.json";

const responsivePhoto = (small: { url: string }, medium: { url: string }, large: { url: string }) => ({
  src: medium.url,
  srcSet: `${small.url} 480w, ${medium.url} 960w, ${large.url} 1440w`,
});

export const servicesOfferings = [
  {
    title: "Materiali pregiati",
    description: "Selezione accurata di materiali di qualità, lavorati con cura da artigiani toscani per garantire durata e bellezza.",
    image: responsivePhoto(materiali480, materiali960, materiali1440),
  },
  {
    title: "Lavorazioni su misura",
    description: "Ogni progetto nasce su misura, valorizzando la personalità di chi lo indossa con dettagli che fanno la differenza.",
    image: responsivePhoto(lavorazioni480, lavorazioni960, lavorazioni1440),
  },
  {
    title: "Unicità oltre le tendenze",
    description: "Creazioni che interpretano la moda con libertà creativa, esaltando carattere e identità invece di inseguire il momento.",
    image: responsivePhoto(unicita480, unicita960, unicita1440),
  },
];