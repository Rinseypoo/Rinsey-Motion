import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SHAPE_FILL, SHAPE_PAGES, shapePath } from '../core/shapes';
import { Sheet, s as kit } from '../ui/kit';
import { color, radius } from '../ui/theme';

const ACROSS = 6;

export const ShapeGlyph = React.memo(function ShapeGlyph({ shape, size, fill = SHAPE_FILL }: { shape: string; size: number; fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d={shapePath(shape)} fill={fill} />
    </Svg>
  );
});

/** Every shape, a page at a time, swiped across. */
export function ShapePicker({ title, onClose, onPick }: { title: string; onClose: () => void; onPick: (shape: string) => void }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const pages = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const cell = Math.floor(width / ACROSS);
  return (
    <Sheet visible onClose={onClose}>
      <Text style={kit.sheetTitle}>{title}</Text>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: cell * 3 || 160 }}>
        <ScrollView
          ref={pages}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(e) => width && setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
          {width > 0 &&
            SHAPE_PAGES.map((shapes, i) => (
              <View key={i} style={[s.page, { width }]}>
                {Math.abs(i - page) <= 1 && shapes.map((shape) => (
                  <Pressable
                    key={shape.id}
                    style={({ pressed }) => [s.cell, { width: cell, height: cell }, pressed && s.pressed]}
                    onPress={() => onPick(shape.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Shape ${shape.name}`}>
                    <ShapeGlyph shape={shape.id} size={cell - 14} />
                  </Pressable>
                ))}
              </View>
            ))}
        </ScrollView>
      </View>
      <View style={s.dots}>
        {SHAPE_PAGES.map((_, i) => (
          <Pressable
            key={i}
            style={s.dotTouch}
            onPress={() => {
              pages.current?.scrollTo({ x: i * width, animated: true });
              setPage(i);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Shapes page ${i + 1}`}>
            <View style={[s.dot, i === page && s.dotOn]} />
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  page: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start' },
  cell: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.s },
  pressed: { backgroundColor: color.raised },
  dots: { flexDirection: 'row', justifyContent: 'center' },
  dotTouch: { width: 30, height: 26, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.line },
  dotOn: { backgroundColor: color.text },
});
