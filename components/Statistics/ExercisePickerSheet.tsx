import { toTitleCase } from "@/helperFiles/helperFunctions";
import { EXERCISETYPE, ProgressExerciseOption } from "@/helperFiles/helperTypes";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

const TYPE_ORDER: string[] = [
  EXERCISETYPE.WEIGHT,
  EXERCISETYPE.BODYWEIGHT,
  EXERCISETYPE.CARDIO,
  EXERCISETYPE.STRETCH,
];

/** How far (px) the handle must be dragged down before releasing closes the sheet. */
const DISMISS_DISTANCE = 120;
/** A downward flick faster than this (px/ms) closes the sheet regardless of distance. */
const DISMISS_VELOCITY = 1;

type ExercisePickerSheetProps = {
  visible: boolean;
  options: ProgressExerciseOption[];
  selectedExerciseId: number | null;
  onSelect: (exerciseId: number) => void;
  onClose: () => void;
};

/**
 * Bottom sheet for choosing an exercise, with a search box and exercise type filter.
 * The search and filter reset each time the sheet opens. It slides up on open, and can be closed by
 * dragging the handle down (slides out) or with the close button, backdrop or back button (fades out).
 */
export default function ExercisePickerSheet({
  visible,
  options,
  selectedExerciseId,
  onSelect,
  onClose,
}: ExercisePickerSheetProps) {
  const { height } = useWindowDimensions();
  const [translateY] = useState(() => new Animated.Value(height));
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState<string | null>(null);

  // Park the sheet off-screen while hidden so it slides up from the bottom when next shown.
  useEffect(() => {
    if (!visible) translateY.setValue(height);
  }, [visible, height, translateY]);

  // Dragging the handle moves the sheet with the finger. Releasing past DISMISS_DISTANCE, or with a
  // quick downward flick, slides it off-screen and closes; otherwise it springs back.
  const handlePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, gesture) => {
          translateY.setValue(Math.max(0, gesture.dy));
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > DISMISS_DISTANCE || gesture.vy > DISMISS_VELOCITY) {
            Animated.timing(translateY, {
              toValue: height,
              duration: 200,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start(() => onClose());
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              bounciness: 4,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [height, onClose, translateY],
  );

  const handleShow = () => {
    setSearchText("");
    setTypeFilter(null);
    Animated.timing(translateY, {
      toValue: 0,
      duration: 250,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const availableTypes = useMemo(
    () => TYPE_ORDER.filter((type) => options.some((option) => option.exerciseType === type)),
    [options],
  );

  const filteredOptions = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return options.filter(
      (option) =>
        (typeFilter === null || option.exerciseType === typeFilter) &&
        (!query || option.name.toLowerCase().includes(query)),
    );
  }, [options, searchText, typeFilter]);

  const typeFilters = [
    { value: null, label: "All" },
    ...availableTypes.map((type) => ({ value: type, label: toTitleCase(type) })),
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onShow={handleShow}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close exercise picker"
        />
        <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]}>
          <View style={styles.handleArea} {...handlePanResponder.panHandlers}>
            <View style={styles.handle} />
          </View>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Choose exercise</Text>
            <Pressable
              onPress={onClose}
              style={styles.closeButton}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color="#bdbdbd" />
            </Pressable>
          </View>

          <View style={styles.controls}>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color="#9a9a9a" />
              <TextInput
                value={searchText}
                onChangeText={setSearchText}
                placeholder="Search exercises"
                placeholderTextColor="#9a9a9a"
                style={styles.searchInput}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {searchText ? (
                <Pressable
                  onPress={() => setSearchText("")}
                  hitSlop={10}
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={18} color="#9a9a9a" />
                </Pressable>
              ) : null}
            </View>

            {availableTypes.length > 1 ? (
              <View style={styles.filterRow}>
                {typeFilters.map((filter) => {
                  const isSelected = filter.value === typeFilter;
                  return (
                    <Pressable
                      key={filter.label}
                      onPress={() => setTypeFilter(filter.value)}
                      hitSlop={{ top: 6, bottom: 6 }}
                      style={[styles.filterChip, isSelected && styles.filterChipSelected]}
                    >
                      <Text style={isSelected ? styles.filterTextSelected : styles.filterText}>
                        {filter.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          <FlatList
            data={filteredOptions}
            keyExtractor={(item) => item.id.toString()}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.emptyText}>No exercises match your search.</Text>}
            renderItem={({ item }) => {
              const isSelected = item.id === selectedExerciseId;
              return (
                <Pressable
                  onPress={() => onSelect(item.id)}
                  android_ripple={{ color: "#2c2c2c" }}
                  style={[styles.row, isSelected && styles.rowSelected]}
                >
                  <Text style={[styles.rowName, isSelected && styles.rowNameSelected]}>
                    {toTitleCase(item.name)}
                  </Text>
                  <Text style={isSelected ? styles.rowTypeSelected : styles.rowType}>
                    {toTitleCase(item.exerciseType)}
                  </Text>
                  {isSelected ? <Ionicons name="checkmark" size={18} color="#2ca0ffff" /> : null}
                </Pressable>
              );
            }}
          />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  sheet: {
    height: "78%",
    backgroundColor: "#171717",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: "#2d2d2d",
    overflow: "hidden",
  },
  handleArea: {
    // Full-width strip so the handle is easy to grab, not just the 4px line.
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 22,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#5c5b5b",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 16,
    paddingRight: 8,
  },
  title: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "600",
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  controls: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 46,
    paddingHorizontal: 14,
    backgroundColor: "#1d1d1d",
    borderWidth: 1,
    borderColor: "#3d3d3d",
    borderRadius: 12,
  },
  searchInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#3d3d3d",
    justifyContent: "center",
  },
  filterChipSelected: {
    backgroundColor: "#2ca0ffff",
    borderColor: "#2ca0ffff",
  },
  filterText: {
    color: "#ffffff",
    fontSize: 12,
  },
  filterTextSelected: {
    color: "#0d0d0d",
    fontSize: 12,
    fontWeight: "600",
  },
  row: {
    minHeight: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: "#2d2d2d",
  },
  rowSelected: {
    backgroundColor: "#1f2a33",
  },
  rowName: {
    flex: 1,
    color: "#ffffff",
    fontSize: 15,
  },
  rowNameSelected: {
    color: "#2ca0ffff",
    fontWeight: "600",
  },
  rowType: {
    color: "#9a9a9a",
    fontSize: 12,
  },
  rowTypeSelected: {
    color: "#9ccfff",
    fontSize: 12,
  },
  emptyText: {
    color: "#bdbdbd",
    fontSize: 14,
    textAlign: "center",
    paddingTop: 32,
  },
});
