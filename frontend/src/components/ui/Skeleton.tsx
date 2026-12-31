import React from 'react';

interface SkeletonProps {
  className?: string;
  width?: string | number;
  height?: string | number;
  rounded?: 'none' | 'sm' | 'md' | 'lg' | 'full';
}

export const Skeleton: React.FC<SkeletonProps> = ({
  className = '',
  width = '100%',
  height = '1em',
  rounded = 'md',
}) => {
  const radiusMap = {
    none: 'rounded-none',
    sm: 'rounded-sm',
    md: 'rounded-md',
    lg: 'rounded-lg',
    full: 'rounded-full',
  };

  return (
    <div
      className={`animate-pulse bg-slate-200 dark:bg-slate-700 ${radiusMap[rounded]} ${className}`}
      style={{ width, height }}
    />
  );
};

interface SkeletonTextProps {
  className?: string;
  lines?: number;
  lineHeight?: string | number;
}

export const SkeletonText: React.FC<SkeletonTextProps> = ({
  className = '',
  lines = 3,
  lineHeight = '1.5em',
}) => {
  return (
    <div className={className}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          width={i === lines - 1 ? '60%' : '100%'}
          height={lineHeight}
          rounded="full"
        />
      ))}
    </div>
  );
};

interface SkeletonCardProps {
  className?: string;
}

export const SkeletonCard: React.FC<SkeletonCardProps> = ({ className = '' }) => {
  return (
    <div
      className={`animate-pulse bg-slate-200 dark:bg-slate-700 rounded-xl border border-slate-200 dark:border-slate-800 ${className}`}
    />
  );
};
