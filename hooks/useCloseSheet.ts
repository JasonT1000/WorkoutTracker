import { router, useNavigation } from 'expo-router';
import { useRef } from 'react';

/**
 * Lets a sheet close only once. router.dismiss() closes whatever is on top, so a second call
 * would close the screen under the sheet. Check canClose() before acting on a tap, as the
 * sheet can still be touched while it animates away.
 */
export const useCloseSheet = () => {
    const navigation = useNavigation()
    // Needed as well as isFocused(), which is still true for a second tap in the same frame
    const hasClosedRef = useRef(false)

    const canClose = () => !hasClosedRef.current && navigation.isFocused()

    const closeSheet = () => {
        if (!canClose()) return
        hasClosedRef.current = true
        router.dismiss()
    }

    return { canClose, closeSheet }
}
