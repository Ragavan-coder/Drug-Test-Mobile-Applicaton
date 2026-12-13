import React, { useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { C } from '../theme';
import { Btn } from './ui';

export function SignaturePad({ onDone }: { onDone: (pngUri: string) => void }) {
  const [paths, setPaths] = useState<string[]>([]); const cur = useRef(''); const [, force] = useState(0); const ref = useRef<React.ComponentRef<typeof View>>(null);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => { cur.current = `M${e.nativeEvent.locationX},${e.nativeEvent.locationY}`; force((n) => n + 1); },
    onPanResponderMove: (e) => { cur.current += ` L${e.nativeEvent.locationX},${e.nativeEvent.locationY}`; force((n) => n + 1); },
    onPanResponderRelease: () => { const p = cur.current; cur.current = ''; setPaths((a) => [...a, p]); },
  })).current;
  return (<View>
    <View ref={ref} collapsable={false} {...pan.panHandlers} accessibilityLabel="Signature area"
      style={{ height: 160, backgroundColor: '#fff', borderRadius: 12 }}>
      <Svg width="100%" height="100%">{[...paths, cur.current].filter(Boolean).map((d, i) => <Path key={i} d={d} stroke="#000" strokeWidth={2.5} fill="none" />)}</Svg>
    </View>
    <Btn tone="ghost" label="Clear" onPress={() => setPaths([])} />
    <Btn label="Confirm signature" disabled={!paths.length} onPress={async () => onDone(await captureRef(ref as Parameters<typeof captureRef>[0], { format: 'png', result: 'tmpfile' }))} />
  </View>);
}
