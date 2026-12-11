import { useEffect, useState } from "react";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from "@/components/ui/carousel";
import metal from "@/assets/home-metal-editorial.webp.asset.json";
import pearl from "@/assets/home-pearl-editorial.webp.asset.json";
import stone from "@/assets/home-stone-editorial.webp.asset.json";

const images = [
  { src: stone.url, alt: "Creazioni della collezione Stone" },
  { src: pearl.url, alt: "Creazioni della collezione Pearl" },
  { src: metal.url, alt: "Creazioni della collezione Metal" },
];

const ServicesImageBanner = () => {
  const [api, setApi] = useState<CarouselApi>();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!api || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => api.scrollNext(), 6000);
    return () => window.clearInterval(timer);
  }, [api, paused]);

  return (
    <section
      aria-label="Galleria immagini Servizi"
      className="mb-16 w-full"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <Carousel setApi={setApi} opts={{ loop: true }} className="w-full overflow-hidden">
        <CarouselContent className="ml-0">
          {images.map((image, index) => (
            <CarouselItem key={image.src} className="relative aspect-video pl-0" aria-label={`${index + 1} di ${images.length}`}>
              <img src={image.src} alt={image.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious aria-label="Immagine precedente" className="left-3 hidden rounded-none border-0 bg-background/80 text-foreground shadow-none hover:bg-background sm:flex" />
        <CarouselNext aria-label="Immagine successiva" className="right-3 hidden rounded-none border-0 bg-background/80 text-foreground shadow-none hover:bg-background sm:flex" />
      </Carousel>
    </section>
  );
};

export default ServicesImageBanner;