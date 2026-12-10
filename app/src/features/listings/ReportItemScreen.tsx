
import { useState } from "react";
import {ActivityIndicator, View, Text, TextInput, Pressable, ScrollView, StyleSheet,} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {ApiError, createListing, type ListingType, type ListingCategory,} from "@/lib/api";
import { useSession } from "@/lib/session";
import { useBuildings } from "@/features/map/useBuildings";
import { CATEGORY_LABELS, LISTING_TYPE_LABELS } from "./labels";

const LISTING_TYPES = Object.keys(LISTING_TYPE_LABELS) as ListingType[];
const CATEGORIES = Object.keys(CATEGORY_LABELS) as ListingCategory[];

/** Allows a signed-in user to report a lost or found item. */
export default function ReportItemScreen() {
  const { status: sessionStatus } = useSession();
  const { buildings, status, errorMessage, retry } = useBuildings();
  const insets = useSafeAreaInsets();

  const [reportType, setReportType] = useState<ListingType>("LOST");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ListingCategory>("OTHER");
  const [description, setDescription] = useState("");
  const [buildingId, setBuildingId] = useState<number | null>(null);
  const [buildingSearch, setBuildingSearch] = useState("");
  const [floor, setFloor] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const filteredBuildings = buildings.filter((building) =>
      building.name.toLowerCase().includes(buildingSearch.trim().toLowerCase())
  );

  const selectedBuilding = buildings.find(
      (building) => building.id === buildingId
  );

  const submitReport = async () => {
    if (saving || sessionStatus !== "signedIn") return;

    setMessage("");

    if (name.trim().length < 4 || name.trim().length > 120) {
      setMessage("Item name must be between 4 and 120 characters.");
      return;
    }

    if (!selectedBuilding) {
      setMessage("Please choose a building.");
      return;
    }

    const trimmedFloor = floor.trim();
    const floorNumber = trimmedFloor ? Number(trimmedFloor) : null;

    if (floorNumber !== null && (!Number.isInteger(floorNumber) || floorNumber < -2 || floorNumber > 20)) {
      setMessage("Floor must be a whole number between -2 and 20.");
      return;
    }

    setSaving(true);

    try {
      await createListing({
        title: name.trim(),
        listingType: reportType,
        category,
        buildingId: selectedBuilding.id,
        description: description.trim() || null,
        floor: floorNumber,
        latitude: selectedBuilding.latitude,
        longitude: selectedBuilding.longitude,
      });

      router.replace("/");
    } catch (caught) {
      if (caught instanceof ApiError) {
        setMessage(
            caught.fieldErrors.length > 0
                ? caught.fieldErrors.map((error) => error.message).join("\n")
                : caught.message
        );
      } else {
        setMessage("Something went wrong submitting your report.");
      }
    } finally {
      setSaving(false);
    }
  };

  if (sessionStatus === "loading") {
    return <ActivityIndicator color="#112E51" />;
  }

  if (sessionStatus !== "signedIn") {
    return (
        <View style={[styles.content, { paddingTop: insets.top + 20 }]}>
          <Text style={styles.message}>Sign in to report an item.</Text>
          <Pressable accessibilityRole="button" style={styles.backButton} onPress={() => router.replace("/")}>
            <Text style={styles.backText}>Go Back</Text>
          </Pressable>
        </View>
    );
  }

  return (
      <ScrollView
          style={styles.container}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 20 },
          ]}
          keyboardShouldPersistTaps="handled"
      >
        <Text accessibilityRole="header" style={styles.title}>
          Report an Item
        </Text>

        <Text style={styles.label}>Report Type</Text>

        <View accessibilityRole="radiogroup" accessibilityLabel="Report type" style={styles.row}>
          {LISTING_TYPES.map((type) => (
              <Pressable
                  key={type}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: reportType === type }}
                  style={[
                    styles.typeButton,
                    reportType === type && styles.selected,
                  ]}
                  onPress={() => setReportType(type)}
              >
                <Text style={[styles.typeText, reportType === type && styles.selectedText,]}>
                  {LISTING_TYPE_LABELS[type]}
                </Text>
              </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Item Name</Text>

        <TextInput
            accessibilityLabel="Item Name"
            style={styles.input}
            placeholder="Example: Blue Water Bottle"
            placeholderTextColor="#55636F"
            maxLength={120}
            value={name}
            onChangeText={setName}
        />

        <Text style={styles.label}>Category</Text>

        <View accessibilityRole="radiogroup" accessibilityLabel="Category" style={styles.choices}>
          {CATEGORIES.map((option) => (
              <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: category === option }}
                  style={[
                    styles.choice,
                    category === option && styles.selected,
                  ]}
                  onPress={() => setCategory(option)}
              >
                <Text style={[styles.typeText, category === option && styles.selectedText,]}>
                  {CATEGORY_LABELS[option]}
                </Text>
              </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Description (optional)</Text>

        <TextInput
            accessibilityLabel="Description"
            style={[styles.input, styles.description]}
            placeholder="Describe the item..."
            placeholderTextColor="#55636F"
            multiline
            maxLength={2000}
            textAlignVertical="top"
            value={description}
            onChangeText={setDescription}
        />

        <Text style={styles.label}>Last known or found location</Text>

        <TextInput
            accessibilityLabel="Search buildings"
            style={styles.input}
            placeholder="Search campus buildings..."
            placeholderTextColor="#55636F"
            value={buildingSearch}
            onChangeText={setBuildingSearch}
        />

        {selectedBuilding ? (
            <Text style={styles.locationText}>
              Selected: {selectedBuilding.name}
            </Text>
        ) : null}

        {status === "loading" || status === "slow" ? (
            <ActivityIndicator color="#112E51" />
        ) : null}

        {status === "error" ? (
            <View>
              <Text role="alert" style={styles.message}>
                {errorMessage}
              </Text>
              <Pressable accessibilityRole="button" style={styles.backButton} onPress={retry}>
                <Text style={styles.backText}>Try again</Text>
              </Pressable>
            </View>
        ) : null}

        {status === "ready" ? (
            <ScrollView style={styles.buildingList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
              {filteredBuildings.map((building) => (
                  <Pressable
                      key={building.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: buildingId === building.id }}
                      style={[
                        styles.buildingOption,
                        buildingId === building.id && styles.selected,
                      ]}
                      onPress={() => setBuildingId(building.id)}
                  >
                    <Text style={[styles.typeText, buildingId === building.id && styles.selectedText,]}>
                      {building.name}
                    </Text>
                  </Pressable>
              ))}

              {filteredBuildings.length === 0 ? (
                  <Text style={styles.locationText}>No buildings found.</Text>
              ) : null}
            </ScrollView>
        ) : null}

        <Text style={styles.label}>Floor (optional)</Text>

        <TextInput
            accessibilityLabel="Floor"
            style={styles.input}
            placeholder="Example: 2"
            placeholderTextColor="#55636F"
            keyboardType="numbers-and-punctuation"
            value={floor}
            onChangeText={setFloor}
        />

        <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: saving }}
            disabled={saving}
            style={[styles.submitButton, saving && styles.disabled]}
            onPress={() => void submitReport()}
        >
          <Text style={styles.submitText}>
            {saving ? "Submitting..." : "Submit Report"}
          </Text>
        </Pressable>

        {message !== "" ? (
            <Text role="alert" style={styles.message}>
              {message}
            </Text>
        ) : null}

        <Pressable accessibilityRole="button" disabled={saving} style={styles.backButton} onPress={() => router.replace("/")}>
          <Text style={styles.backText}>Go Back</Text>
        </Pressable>
      </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: "#F5F5F5",},
  content: {padding: 20, paddingBottom: 50,},
  title: {fontSize: 28, fontWeight: "bold", color: "#112E51", marginBottom: 20,},
  label: {fontSize: 16, fontWeight: "bold", color: "#112E51", marginTop: 15, marginBottom: 8,},
  row: {flexDirection: "row", gap: 10,},
  typeButton: {flex: 1, padding: 14, borderWidth: 1, borderColor: "#112E51", borderRadius: 8, alignItems: "center",},
  selected: {backgroundColor: "#112E51",},
  typeText: {color: "#112E51", fontWeight: "bold",},
  selectedText: {color: "#FFFFFF",},
  input: {backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CCCCCC", borderRadius: 8, padding: 12, fontSize: 16, color: "#112E51",},
  description: {height: 110,},
  choices: {flexDirection: "row", flexWrap: "wrap", gap: 8,},
  choice: {borderColor: "#112E51", borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10,},
  buildingList: {maxHeight: 180, marginTop: 8, borderWidth: 1, borderColor: "#CCCCCC", borderRadius: 8, backgroundColor: "#FFFFFF",},
  buildingOption: {padding: 12, borderBottomWidth: 1, borderBottomColor: "#E3E8EE",},
  locationText: {color: "#112E51", fontSize: 14, padding: 8,},
  submitButton: {backgroundColor: "#112E51", padding: 16, borderRadius: 10, alignItems: "center", marginTop: 30,},
  submitText: {color: "#FFFFFF", fontSize: 16, fontWeight: "bold",},
  disabled: {opacity: 0.6,},
  message: {color: "#8A0B20", fontSize: 15, marginTop: 16, textAlign: "center",},
  backButton: {alignItems: "center", padding: 15, marginTop: 12,},
  backText: {color: "#112E51", fontWeight: "bold",},
});
