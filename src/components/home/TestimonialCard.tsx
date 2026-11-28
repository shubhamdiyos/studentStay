// src/components/home/TestimonialCard.tsx
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'; // Import Avatar components
import { Quote } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TestimonialCardProps {
  quote: string;
  author: string;
  detail: string;
  avatarSeed?: string; // For generating consistent placeholder images
  className?: string;
}

export default function TestimonialCard({ quote, author, detail, avatarSeed, className }: TestimonialCardProps) {
  const authorInitials = author.split(' ').map(n => n[0]).join('').substring(0,2).toUpperCase();
  
  return (
    <Card className={cn(
        "bg-card border-border shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_10px_28px_-14px_hsl(var(--foreground)/0.2)] flex flex-col h-full",
        className
    )}>
      <CardHeader className="pb-3">
        <Quote className="h-7 w-7 text-accent mb-1" />
      </CardHeader>
      <CardContent className="flex-grow">
        <p className="font-display text-lg italic text-foreground leading-relaxed">&ldquo;{quote}&rdquo;</p>
      </CardContent>
      <CardFooter className="pt-4 mt-auto border-t border-dashed border-border">
        <div className="flex items-center gap-3 w-full">
          <Avatar className="h-11 w-11 border border-border">
            <AvatarImage
              src={avatarSeed ? `https://picsum.photos/seed/${avatarSeed}/80/80` : undefined}
              alt={author}
              data-ai-hint="person portrait"
            />
            <AvatarFallback className="bg-secondary text-secondary-foreground font-semibold">{authorInitials}</AvatarFallback>
          </Avatar>
          <div className="text-sm">
            <p className="font-semibold text-foreground">{author}</p>
            <p className="text-muted-foreground">{detail}</p>
          </div>
        </div>
      </CardFooter>
    </Card>
  );
}
