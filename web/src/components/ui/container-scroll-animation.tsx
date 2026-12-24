import React, { useEffect, useRef, useState } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";

/**
 * Adapted from 21st.dev saved component: Container Scroll Animation (id: 1081, @manuarora700).
 * Upgraded to `motion/react`, `useReducedMotion()`, and locked `:root` CSS design tokens.
 */
export function ContainerScroll({
  titleComponent,
  children,
}: {
  titleComponent: React.ReactNode;
  children: React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "center center"],
  });

  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const rotate = useTransform(scrollYProgress, [0, 1], [isMobile ? 8 : 16, 0]);
  const scale = useTransform(
    scrollYProgress,
    [0, 1],
    isMobile ? [0.96, 1] : [1.03, 1]
  );
  const translate = useTransform(scrollYProgress, [0, 1], [isMobile ? 16 : 36, 0]);

  return (
    <div
      ref={containerRef}
      className="relative mx-auto w-full max-w-6xl px-4 sm:px-6 pt-4 pb-12 md:pt-8 md:pb-20"
    >
      <div className="relative w-full" style={{ perspective: "1200px" }}>
        <ScrollHeader
          translate={shouldReduceMotion ? 0 : translate}
          titleComponent={titleComponent}
        />
        <ScrollCard
          rotate={shouldReduceMotion ? 0 : rotate}
          scale={shouldReduceMotion ? 1 : scale}
        >
          {children}
        </ScrollCard>
      </div>
    </div>
  );
}

function ScrollHeader({
  translate,
  titleComponent,
}: {
  translate: MotionValue<number> | number;
  titleComponent: React.ReactNode;
}) {
  return (
    <motion.div style={{ translateY: translate }} className="mx-auto max-w-4xl">
      {titleComponent}
    </motion.div>
  );
}

function ScrollCard({
  rotate,
  scale,
  children,
}: {
  rotate: MotionValue<number> | number;
  scale: MotionValue<number> | number;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      style={{
        rotateX: rotate,
        scale,
        backgroundColor: "var(--stage-shell)",
        borderColor: "var(--stage-border)",
        borderRadius: "var(--radius-stage)",
      }}
      className="stage-frame-shadow mx-auto mt-8 w-full border p-2 sm:p-3 md:p-4"
    >
      <div
        style={{
          backgroundColor: "var(--stage-panel)",
          borderColor: "var(--stage-border)",
          borderRadius: "var(--radius-lg)",
        }}
        className="w-full overflow-hidden border"
      >
        {children}
      </div>
    </motion.div>
  );
}
