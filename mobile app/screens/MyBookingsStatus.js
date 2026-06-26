import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Dimensions,
  Platform,
  StatusBar as RNStatusBar,
  Modal,
  Alert,
  Linking
} from 'react-native';
import { bookingService, hallService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const { width, height } = Dimensions.get('window');

// Global cache for hall structures to survive screen unmounts and ensure instantaneous UI rendering
let hallsCacheMap = null;

export default function MyBookingsStatus() {
  const nav = useNavigation();
  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState([]);
  const [filteredBookings, setFilteredBookings] = useState([]);
  const [hallsMap, setHallsMap] = useState({});
  const [userModalVisible, setUserModalVisible] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [activeTab, setActiveTab] = useState('all'); // 'all', 'approved', 'pending', 'rejected'

  useEffect(() => {
    let mounted = true;
    let unsub = null;
    
    const setup = async () => {
      try {
        const user = authService.getCurrentUser();
        if (!user) {
          nav.navigate('Auth');
          return;
        }

        // 1. Fetch halls list once and populate global cache map if empty (avoids N+1 sequential firestore hits)
        if (!hallsCacheMap) {
          try {
            const allHalls = await hallService.getAllHalls();
            const map = {};
            (allHalls || []).forEach(h => {
              if (h && h.id) map[h.id] = h;
            });
            hallsCacheMap = map;
          } catch (err) {
            console.error('[MyBookingsStatus] Global cache prefetch failed:', err);
          }
        }

        // Apply the pre-fetched cache map immediately to avoid initial render delay
        if (hallsCacheMap && mounted) {
          setHallsMap(hallsCacheMap);
        }

        // 2. Setup the real-time subscription for bookings
        unsub = bookingService.subscribeToBookingsByUser(user.uid, async (bks) => {
          if (!mounted) return;

          // Sort by date descending (newest first)
          const sorted = (bks || []).sort((a, b) => {
            return new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date);
          });

          setBookings(sorted);

          // Detect any dynamically added halls that aren't inside our global halls cache map (robust fail-safe)
          const cachedKeys = hallsCacheMap ? Object.keys(hallsCacheMap) : [];
          const missingIds = sorted
            .map(x => x.hallId)
            .filter(Boolean)
            .filter(id => !cachedKeys.includes(id));

          if (missingIds.length > 0) {
            const mapUpdate = { ...(hallsCacheMap || {}) };
            await Promise.all(missingIds.map(async (id) => {
              try {
                const h = await hallService.getHall(id);
                if (h) {
                  mapUpdate[id] = h;
                  if (hallsCacheMap) hallsCacheMap[id] = h;
                }
              } catch (e) {
                // ignore
              }
            }));
            if (!mounted) return;
            setHallsMap(mapUpdate);
          } else {
            if (!mounted) return;
            setHallsMap(hallsCacheMap || {});
          }
          
          setLoading(false);
        });
      } catch (error) {
        console.error('[MyBookingsStatus] Error inside subscription setup:', error);
        if (mounted) setLoading(false);
      }
    };

    setup();
    return () => { 
      mounted = false; 
      if (unsub) unsub(); 
    };
  }, [nav]);

  // Apply tab filters whenever bookings list or activeTab changes
  useEffect(() => {
    if (activeTab === 'all') {
      setFilteredBookings(bookings);
    } else {
      setFilteredBookings(bookings.filter(b => (b.status || '').toLowerCase() === activeTab));
    }
  }, [bookings, activeTab]);

  const handleOpenLocation = async () => {
    if (!selectedBooking || !hallsMap[selectedBooking.hallId]) {
      Alert.alert('Error', 'Location details not available for this hall.');
      return;
    }

    const hall = hallsMap[selectedBooking.hallId];
    const lat = hall.latitude || (hall.coords && hall.coords.latitude);
    const lng = hall.longitude || (hall.coords && hall.coords.longitude);

    if (!lat || !lng) {
      Alert.alert('Info', 'Geographic coordinates are not set for this venue.');
      return;
    }

    const url = Platform.select({
      ios: `maps:0,0?q=${lat},${lng}`,
      android: `geo:0,0?q=${lat},${lng}(${hall.name})`
    }) || `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
      }
    } catch (err) {
      console.error('Error opening maps:', err);
      Alert.alert('Error', 'Could not open map application.');
    }
  };

  const getStatusColor = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'approved') {
      return { 
        bg: 'rgba(16, 185, 129, 0.08)', 
        border: 'rgba(16, 185, 129, 0.3)',
        text: '#10B981', 
        icon: 'checkmark-circle-outline', 
        glow: 'rgba(16, 185, 129, 0.15)',
        badgeBg: '#E6F4EA'
      };
    }
    if (s === 'cancelled' || s === 'rejected') {
      return { 
        bg: 'rgba(239, 68, 68, 0.08)', 
        border: 'rgba(239, 68, 68, 0.3)',
        text: '#EF4444', 
        icon: 'close-circle-outline', 
        glow: 'rgba(239, 68, 68, 0.15)',
        badgeBg: '#FCE8E6'
      };
    }
    return { 
      bg: 'rgba(245, 158, 11, 0.08)', 
      border: 'rgba(245, 158, 11, 0.3)',
      text: '#F59E0B', 
      icon: 'hourglass-outline', 
      glow: 'rgba(245, 158, 11, 0.15)',
      badgeBg: '#FEF7E0'
    };
  };

  const handleDownloadPDF = async () => {
    if (!selectedBooking) return;
    setDownloading(true);
    try {
      const hall = hallsMap[selectedBooking.hallId] || {};
      const lat = hall.latitude || (hall.coords && hall.coords.latitude);
      const lng = hall.longitude || (hall.coords && hall.coords.longitude);
      const mapUrl = lat && lng ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null;

      const htmlContent = `
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
              body { font-family: 'Segoe UI', 'Helvetica', 'Arial', sans-serif; padding: 40px; color: #1e293b; background: #ffffff; line-height: 1.5; }
              .header { text-align: center; border-bottom: 2px solid #7B1113; padding-bottom: 25px; margin-bottom: 35px; }
              .title { color: #7B1113; font-size: 26px; font-weight: 800; margin: 0; text-transform: uppercase; letter-spacing: 1px; }
              .subtitle { font-size: 15px; color: #475569; margin-top: 6px; font-weight: 600; letter-spacing: 0.5px; }
              .ticket-container { border: 1px solid #e2e8f0; border-radius: 12px; padding: 30px; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.05); background: #f8fafc; }
              .label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; margin-bottom: 6px; letter-spacing: 1px; }
              .value { font-size: 16px; margin-bottom: 22px; color: #0f172a; font-weight: 600; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
              .value-bold { font-size: 20px; color: #7B1113; font-weight: 800; }
              .status-badge { display: inline-block; padding: 8px 18px; border-radius: 20px; font-weight: 700; font-size: 13px; margin-top: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
              .approved { background-color: #d1fae5; color: #065f46; border: 1px solid #a7f3d0; }
              .pending { background-color: #fef3c7; color: #92400e; border: 1px solid #fde68a; }
              .rejected { background-color: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
              .footer { margin-top: 60px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 25px; }
              .footer-bold { font-weight: 700; color: #7B1113; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1 class="title">UNIVERSITY OF SRI JAYEWARDENEPURA</h1>
              <p class="subtitle">Official Booking Verification Slip</p>
            </div>
            
            <div class="ticket-container">
              <div class="label">VENUE / VENUE HALL</div>
              <div class="value value-bold">
                ${selectedBooking.hallName || 'N/A'}
                ${mapUrl ? `
                  <a href="${mapUrl}" style="text-decoration: none; margin-left: 12px; color: #7B1113; font-weight: 800; font-size: 13px; border: 1px solid #7B1113; padding: 4px 10px; border-radius: 4px; background: #fff;">
                    📍 VIEW ON MAP
                  </a>` : ''}
              </div>
              
              <div style="display: flex; justify-content: space-between;">
                <div style="flex: 1; margin-right: 15px;">
                  <div class="label">DATE</div>
                  <div class="value">${selectedBooking.date || 'N/A'}</div>
                </div>
                <div style="flex: 1;">
                  <div class="label">TIME SLOT</div>
                  <div class="value">${selectedBooking.timeSlot || 'N/A'}</div>
                </div>
              </div>
              
              <div class="label">RESERVATION PURPOSE</div>
              <div class="value">${selectedBooking.purpose || 'N/A'}</div>
              
              <div class="label">REFERENCE SECURE ID</div>
              <div class="value" style="font-family: monospace; font-size: 14px;">${selectedBooking.id || 'N/A'}</div>
              
              <div class="label">RESERVATION STATUS</div>
              <div class="status-badge ${selectedBooking.status || 'pending'}">
                ${(selectedBooking.status || 'Pending').toUpperCase()}
              </div>
            </div>
            
            <div class="footer">
              <p>Generated electronically on <span class="footer-bold">${new Date().toLocaleString()}</span></p>
              <p>University of Sri Jayewardenepura, Gangodawila, Nugegoda, Sri Lanka</p>
              <p><i>Note: Please present this verification slip upon entry or verification requests.</i></p>
            </div>
          </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html: htmlContent });
      await Sharing.shareAsync(uri, { UTI: '.pdf', mimeType: 'application/pdf' });
    } catch (error) {
      console.error('[MyBookingsStatus] PDF Generation failed:', error);
      Alert.alert('Error', 'Failed to generate PDF slip.');
    } finally {
      setDownloading(false);
    }
  };

  const getTabCount = (status) => {
    if (status === 'all') return bookings.length;
    return bookings.filter(b => (b.status || '').toLowerCase() === status).length;
  };

  const renderItem = ({ item }) => {
    const hall = hallsMap[item.hallId] || {};
    const image = (hall.images && hall.images.length > 0) ? hall.images[0] : hall.imageUrl || null;
    const statusStyle = getStatusColor(item.status);

    return (
      <TouchableOpacity
        style={styles.bookingCard}
        onPress={() => {
          setSelectedBooking(item);
          setUserModalVisible(true);
        }}
        activeOpacity={0.9}
      >
        <View style={styles.cardHeader}>
          {image ? (
            <Image source={{ uri: image }} style={styles.cardImage} />
          ) : (
            <LinearGradient
              colors={['#7B1113', '#4A0607']}
              style={styles.cardImagePlaceholder}
            >
              <Ionicons name="school-outline" size={26} color="#FFD700" />
            </LinearGradient>
          )}
          
          <View style={styles.cardMainDetails}>
            <Text style={styles.cardHallName} numberOfLines={1}>
              {hall.name || item.hallName || 'USJP Venue'}
            </Text>
            
            <View style={styles.badgeRow}>
              <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg, borderColor: statusStyle.border }]}>
                <Ionicons name={statusStyle.icon} size={12} color={statusStyle.text} style={{ marginRight: 4 }} />
                <Text style={[styles.statusBadgeText, { color: statusStyle.text }]}>
                  {(item.status || 'Pending').toUpperCase()}
                </Text>
              </View>
              {item.type && (
                <View style={styles.typeBadge}>
                  <Text style={styles.typeBadgeText}>{item.type.toUpperCase()}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        <View style={styles.cardDivider} />

        <View style={styles.cardBody}>
          <View style={styles.bodyGrid}>
            <View style={styles.gridColumn}>
              <View style={styles.metaLabelRow}>
                <Ionicons name="calendar-outline" size={13} color="#64748b" style={{ marginRight: 4 }} />
                <Text style={styles.metaLabel}>DATE</Text>
              </View>
              <Text style={styles.metaValue}>{item.date || item.day || 'N/A'}</Text>
            </View>
            
            <View style={styles.gridColumn}>
              <View style={styles.metaLabelRow}>
                <Ionicons name="time-outline" size={13} color="#64748b" style={{ marginRight: 4 }} />
                <Text style={styles.metaLabel}>TIME SLOT</Text>
              </View>
              <Text style={styles.metaValue} numberOfLines={1}>{item.timeSlot || 'All Day'}</Text>
            </View>
          </View>

          {item.purpose ? (
            <View style={styles.purposeContainer}>
              <Text style={styles.purposeLabel}>PURPOSE:</Text>
              <Text style={styles.purposeText} numberOfLines={1}>{item.purpose}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.cardArrow}>
          <Ionicons name="chevron-forward" size={18} color="#7B1113" />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="#7B1113" />

      {/* Modern Gradient Frosted Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#560B0D', '#340607']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.headerGradient}
        >
          <View style={styles.headerTopBar}>
            <TouchableOpacity onPress={() => nav.goBack()} style={styles.backButton}>
              <Ionicons name="chevron-back" size={24} color="#fff" />
            </TouchableOpacity>
            
            <View style={styles.headerCenter}>
              <Text style={styles.headerTitle}>My Bookings</Text>
              <View style={styles.headerDecorativeLine} />
              <Text style={styles.headerSubtitle}>UNIVERSITY OF SRI JAYEWARDENEPURA</Text>
            </View>
            
            <View style={{ width: 44 }} />
          </View>
        </LinearGradient>
      </View>

      {/* Tabs Filter Row */}
      <View style={styles.tabOuterContainer}>
        <View style={styles.tabContainer}>
          {[
            { key: 'all', label: 'All' },
            { key: 'approved', label: 'Approved' },
            { key: 'pending', label: 'Pending' },
            { key: 'rejected', label: 'Declined' }
          ].map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.tabButton,
                  isActive && styles.activeTabButton
                ]}
                onPress={() => setActiveTab(tab.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.tabText, isActive && styles.activeTabText]}>
                  {tab.label}
                </Text>
                <View style={[styles.tabBadge, isActive ? styles.activeTabBadge : styles.inactiveTabBadge]}>
                  <Text style={[styles.tabBadgeText, isActive ? styles.activeTabBadgeText : styles.inactiveTabBadgeText]}>
                    {getTabCount(tab.key)}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#7B1113" />
          <Text style={styles.loadingText}>Fetching your reservations...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredBookings}
          keyExtractor={(i) => i.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconBg}>
                <Ionicons name="calendar-clear-outline" size={44} color="#7B1113" />
              </View>
              <Text style={styles.emptyTitle}>No Bookings Found</Text>
              <Text style={styles.emptyText}>
                {activeTab === 'all' 
                  ? "You haven't reserved any lecture halls yet." 
                  : `You have no active ${activeTab} reservations at the moment.`}
              </Text>
              <TouchableOpacity
                style={styles.browseBtn}
                onPress={() => nav.navigate('HallList')}
              >
                <LinearGradient
                  colors={['#7B1113', '#560B0D']}
                  style={styles.browseBtnGradient}
                >
                  <Text style={styles.browseBtnText}>Book Venue Now</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {/* High-Fidelity Ticket Verification Slip Modal */}
      <Modal
        visible={userModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => { setUserModalVisible(false); setSelectedBooking(null); }}
      >
        <View style={styles.modalOverlay}>
          {selectedBooking ? (
            <View style={styles.ticketContainer}>
              
              {/* Ticket Top Part: University Branding Details */}
              <View style={styles.ticketTopPart}>
                <LinearGradient
                  colors={['#7B1113', '#4A0607']}
                  style={StyleSheet.absoluteFillObject}
                />
                
                <View style={styles.ticketHeader}>
                  <View style={styles.ticketLogoContainer}>
                    <Ionicons name="school" size={20} color="#FFD700" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ticketLogoText}>UNIVERSITY OF SRI JAYEWARDENEPURA</Text>
                    <Text style={styles.ticketTitle}>BOOKING VERIFICATION SLIP</Text>
                  </View>
                  <TouchableOpacity 
                    onPress={() => { setUserModalVisible(false); setSelectedBooking(null); }}
                    style={styles.closeModalBtn}
                  >
                    <Ionicons name="close" size={20} color="#ffffff" />
                  </TouchableOpacity>
                </View>

                {/* Status Indicator Panel */}
                <View style={[
                  styles.ticketStatusContainer,
                  { backgroundColor: selectedBooking.status === 'approved' ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)' }
                ]}>
                  <View style={[
                    styles.statusIndicatorPulse, 
                    { backgroundColor: selectedBooking.status === 'approved' ? '#10B981' : '#F59E0B' }
                  ]} />
                  <Text style={[
                    styles.ticketStatusLabel, 
                    { color: selectedBooking.status === 'approved' ? '#10B981' : '#F59E0B' }
                  ]}>
                    RESERVATION STATUS: {(selectedBooking.status || 'Pending').toUpperCase()}
                  </Text>
                </View>

                {/* Grid Fields */}
                <View style={styles.ticketGridContainer}>
                  <View style={styles.gridRowFull}>
                    <Text style={styles.ticketGridLabel}>RESERVED VENUE</Text>
                    <Text style={styles.ticketGridValueBold}>{selectedBooking.hallName || '-'}</Text>
                  </View>
                  
                  <View style={styles.ticketSplitRow}>
                    <View style={styles.gridColumnHalf}>
                      <Text style={styles.ticketGridLabel}>BOOKING DATE</Text>
                      <Text style={styles.ticketGridValue}>{selectedBooking.date || '-'}</Text>
                    </View>
                    <View style={[styles.gridColumnHalf, { paddingLeft: 12 }]}>
                      <Text style={styles.ticketGridLabel}>TIME SLOT</Text>
                      <Text style={styles.ticketGridValue}>{selectedBooking.timeSlot || '-'}</Text>
                    </View>
                  </View>

                  <View style={styles.gridRowFull}>
                    <Text style={styles.ticketGridLabel}>PURPOSE OF BOOKING</Text>
                    <Text style={styles.ticketGridValue} numberOfLines={2}>{selectedBooking.purpose || '-'}</Text>
                  </View>

                  <View style={styles.ticketSplitRow}>
                    <View style={styles.gridColumnHalf}>
                      <Text style={styles.ticketGridLabel}>SECURE REFERENCE ID</Text>
                      <Text style={styles.ticketGridValueMonospace} numberOfLines={1}>
                        {(selectedBooking.id || '-').toUpperCase()}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              {/* Physical Ticket Jagged Tear Notch Divider */}
              <View style={styles.notchDivider}>
                <View style={styles.leftTearNotch} />
                <View style={styles.dashedTearLine} />
                <View style={styles.rightTearNotch} />
              </View>

              {/* Ticket Bottom Part: Real high-fidelity Barcode Stub */}
              <View style={styles.ticketBottomPart}>
                <View style={styles.barcodeWrapper}>
                  <View style={styles.barcodeLinesContainer}>
                    {/* Simulated vertical barcode lines with custom realistic widths */}
                    {[1.5, 3.5, 1, 2, 4, 1.5, 3, 2, 1, 4, 2, 1, 3.5, 2, 4, 1, 2.5, 1, 3].map((w, idx) => (
                      <View 
                        key={idx} 
                        style={[
                          styles.barcodeLine, 
                          { 
                            width: w, 
                            marginRight: idx % 4 === 0 ? 3 : 1.8,
                            opacity: idx % 5 === 0 ? 0.75 : 1
                          }
                        ]} 
                      />
                    ))}
                  </View>
                  <Text style={styles.barcodeText}>
                    USJP-SLIP-{selectedBooking.id ? selectedBooking.id.substring(0, 10).toUpperCase() : 'SECURE'}
                  </Text>
                </View>

                {/* Verification Actions */}
                <View style={styles.actionButtonContainer}>
                  <TouchableOpacity
                    style={styles.mapButton}
                    onPress={handleOpenLocation}
                  >
                    <Ionicons name="map-outline" size={18} color="#7B1113" style={{ marginRight: 6 }} />
                    <Text style={styles.mapButtonText}>Find Venue</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.pdfButton}
                    onPress={handleDownloadPDF}
                    disabled={downloading}
                  >
                    <LinearGradient
                      colors={['#7B1113', '#4A0607']}
                      style={styles.pdfButtonGradient}
                    >
                      {downloading ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <>
                          <Ionicons name="share-social-outline" size={18} color="#fff" style={{ marginRight: 6 }} />
                          <Text style={styles.pdfButtonText}>Share Slip</Text>
                        </>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              </View>
              
            </View>
          ) : (
            <View style={styles.ticketLoader}>
              <ActivityIndicator color="#ffffff" size="large" />
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA'
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30
  },
  loadingText: {
    marginTop: 12,
    color: '#475569',
    fontWeight: '600',
    fontSize: 14,
  },

  // Premium Header
  headerContainer: {
    height: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 110 : 140,
    zIndex: 10,
    elevation: 8,
    shadowColor: '#7B1113',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  headerGradient: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 36,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: RNStatusBar.currentHeight || 24,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  headerCenter: {
    alignItems: 'center',
    flex: 1,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  headerDecorativeLine: {
    width: 32,
    height: 2,
    backgroundColor: '#FFD700',
    marginVertical: 4,
    borderRadius: 1,
  },
  headerSubtitle: {
    color: '#FFD700',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
  },

  // Elegant Filter Tabs
  tabOuterContainer: {
    paddingHorizontal: 16,
    marginTop: -22,
    zIndex: 20,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 6,
    elevation: 6,
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 14,
  },
  activeTabButton: {
    backgroundColor: '#7B1113',
    elevation: 2,
    shadowColor: '#7B1113',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  activeTabText: {
    color: '#FFFFFF',
  },
  tabBadge: {
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  activeTabBadge: {
    backgroundColor: 'rgba(255, 215, 0, 0.25)',
  },
  inactiveTabBadge: {
    backgroundColor: '#F1F5F9',
  },
  tabBadgeText: {
    fontSize: 9,
    fontWeight: '900',
  },
  activeTabBadgeText: {
    color: '#FFD700',
  },
  inactiveTabBadgeText: {
    color: '#64748B',
  },

  // FlatList content
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 110,
  },

  // Premium Booking Card Design
  bookingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    marginBottom: 16,
    padding: 16,
    elevation: 3,
    shadowColor: '#0f172a',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    borderWidth: 1,
    borderColor: '#F1F5F9',
    position: 'relative',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardImage: {
    width: 66,
    height: 66,
    borderRadius: 14,
    resizeMode: 'cover',
  },
  cardImagePlaceholder: {
    width: 66,
    height: 66,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMainDetails: {
    flex: 1,
    paddingLeft: 14,
  },
  cardHallName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  typeBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  typeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#475569',
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 12,
  },
  cardBody: {
    gap: 8,
  },
  bodyGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  gridColumn: {
    flex: 1,
  },
  metaLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  metaLabel: {
    fontSize: 9,
    color: '#94A3B8',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  metaValue: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '700',
  },
  purposeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF8F8',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 4,
  },
  purposeLabel: {
    fontSize: 9,
    color: '#7B1113',
    fontWeight: '800',
    marginRight: 6,
  },
  purposeText: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '600',
    flex: 1,
  },
  cardArrow: {
    position: 'absolute',
    right: 16,
    top: '50%',
    marginTop: -9,
  },

  // Empty State Layout
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 64,
    paddingHorizontal: 20,
  },
  emptyIconBg: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#FDF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 24,
    maxWidth: 280,
  },
  browseBtn: {
    borderRadius: 24,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#7B1113',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  browseBtnGradient: {
    paddingVertical: 12,
    paddingHorizontal: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  browseBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.5,
  },

  // High-Fidelity Ticket Verification Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 2, 3, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  ticketContainer: {
    width: '100%',
    maxWidth: 350,
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  ticketTopPart: {
    padding: 20,
    position: 'relative',
  },
  ticketHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    zIndex: 1,
  },
  ticketLogoContainer: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.3)',
  },
  ticketLogoText: {
    color: '#FFD700',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  ticketTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  closeModalBtn: {
    padding: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 15,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketStatusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 18,
    zIndex: 1,
  },
  statusIndicatorPulse: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  ticketStatusLabel: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  ticketGridContainer: {
    gap: 14,
    zIndex: 1,
  },
  gridRowFull: {
    gap: 3,
  },
  ticketSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gridColumnHalf: {
    flex: 1,
    gap: 3,
  },
  ticketGridLabel: {
    fontSize: 9,
    color: 'rgba(255, 255, 255, 0.5)',
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  ticketGridValue: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  ticketGridValueBold: {
    fontSize: 17,
    color: '#FFD700',
    fontWeight: '900',
  },
  ticketGridValueMonospace: {
    fontSize: 11,
    color: '#E2E8F0',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: '700',
  },

  // Physical Ticket Jagged Tear Notch Divider
  notchDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    height: 20,
    position: 'relative',
  },
  leftTearNotch: {
    position: 'absolute',
    left: -10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 2, 3, 0.85)',
    zIndex: 2,
  },
  rightTearNotch: {
    position: 'absolute',
    right: -10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 2, 3, 0.85)',
    zIndex: 2,
  },
  dashedTearLine: {
    flex: 1,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginHorizontal: 14,
    height: 1,
  },

  // Ticket Bottom Part
  ticketBottomPart: {
    backgroundColor: '#FFFFFF',
    padding: 20,
    alignItems: 'center',
  },
  barcodeWrapper: {
    alignItems: 'center',
    marginBottom: 18,
  },
  barcodeLinesContainer: {
    flexDirection: 'row',
    height: 36,
    alignItems: 'center',
    marginBottom: 6,
  },
  barcodeLine: {
    height: '100%',
    backgroundColor: '#1E293B',
  },
  barcodeText: {
    fontSize: 9,
    color: '#64748B',
    fontWeight: '800',
    letterSpacing: 1.5,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  actionButtonContainer: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#7B1113',
    backgroundColor: '#FFFFFF',
    flex: 1,
  },
  mapButtonText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#7B1113',
  },
  pdfButton: {
    borderRadius: 12,
    overflow: 'hidden',
    flex: 1.2,
    elevation: 3,
    shadowColor: '#7B1113',
    shadowOpacity: 0.25,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  pdfButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
  },
  pdfButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  ticketLoader: {
    width: 320,
    height: 400,
    justifyContent: 'center',
    alignItems: 'center',
  }
});
